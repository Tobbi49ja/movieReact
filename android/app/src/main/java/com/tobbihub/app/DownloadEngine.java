package com.tobbihub.app;

import android.content.Context;
import android.os.Environment;
import android.os.PowerManager;
import android.os.StatFs;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileReader;
import java.io.FileWriter;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

public class DownloadEngine {
    private static final String TAG = "DownloadEngine";
    private static final int MAX_RETRIES = 5;
    private static final int[] RETRY_DELAYS_MS = {1000, 2000, 4000, 8000, 12000};
    private static final int WORKER_THREADS = 3;
    private static final int MAX_CONCURRENT_DOWNLOADS = 2;
    private static final int SAVE_INTERVAL_MS = 5000;
    private static final int PROGRESS_INTERVAL_MS = 1000;
    private static final int CONSECUTIVE_AUTH_ERRORS_LIMIT = 3;
    private static final int NETWORK_WAIT_MS = 10 * 60 * 1000;

    public interface Listener {
        void onStarted(String id);
        void onProgress(JSONObject p);
        void onPaused(String id);
        void onComplete(String id, String path, long size);
        void onError(String id, String code, String msg);
    }

    private final Context context;
    private final Listener listener;
    private ExecutorService executor = Executors.newFixedThreadPool(MAX_CONCURRENT_DOWNLOADS);
    private final ScheduledExecutorService timerExecutor = Executors.newSingleThreadScheduledExecutor();
    private final Map<String, DownloadTask> activeTasks = Collections.synchronizedMap(new HashMap<>());

    public DownloadEngine(Context ctx, Listener l) {
        this.context = ctx.getApplicationContext();
        this.listener = l;
        reconcileOnLaunch();
    }

    // Stage 1C: no task is active on a fresh engine, so any manifest still
    // marked "downloading" is stale from a previous process. Persist it as
    // "paused" so it is resumable instead of stuck.
    private void reconcileOnLaunch() {
        if (DownloadService.running) return;
        File baseDir = getBaseDownloadsDir();
        if (baseDir == null || !baseDir.exists()) return;
        File[] folders = baseDir.listFiles(File::isDirectory);
        if (folders == null) return;
        for (File folder : folders) {
            DownloadManifest manifest = DownloadManifest.load(folder);
            if (manifest != null && "downloading".equals(manifest.status)) {
                manifest.status = "paused";
                manifest.updatedAt = System.currentTimeMillis();
                manifest.save(folder);
            }
        }
    }

    public void start(JSONObject req) {
        String id = req.optString("id");
        if (id.isEmpty()) {
            notifyError(id, "INVALID", "Missing id");
            return;
        }

        if (activeTasks.containsKey(id)) {
            notifyError(id, "INVALID", "Download already in progress");
            return;
        }

        if (executor.isShutdown()) {
            executor = Executors.newFixedThreadPool(MAX_CONCURRENT_DOWNLOADS);
        }
        executor.execute(() -> runDownload(id, req));
    }

    public void pause(String id) {
        DownloadTask task = activeTasks.get(id);
        if (task != null) {
            task.pause();
        }
    }

    public void cancel(String id) {
        DownloadTask task = activeTasks.remove(id);
        if (task != null) {
            task.cancel();
            deleteFolder(task.folder);
        }
        if (id == null || id.isEmpty() || id.contains("/") || id.contains("\\") || id.contains("..")) {
            return;
        }
        File base = getBaseDownloadsDir();
        File f = null;
        if (base != null) {
            f = new File(base, id);
            if (f.exists() && f.isDirectory()) {
                deleteFolder(f);
            }
        }
        Log.d("Downloader", "cancel id=" + id + " folderGone=" + (f == null || !f.exists()));
    }

    public void resume(String id, JSONObject newReq) {
        DownloadTask task = activeTasks.get(id);
        if (task != null) { task.resume(newReq); return; }
        JSONObject base = createResumeReq(id);
        try {
            if (newReq != null) {
                java.util.Iterator<String> keys = newReq.keys();
                while (keys.hasNext()) { String k = keys.next(); base.put(k, newReq.opt(k)); }
                JSONObject q = newReq.optJSONObject("quality");
                if (q != null && !q.optString("url", "").isEmpty()) base.put("url", q.optString("url"));
                JSONObject h = newReq.optJSONObject("headers");
                if (h != null) {
                    java.util.Iterator<String> hk = h.keys();
                    while (hk.hasNext()) {
                        String name = hk.next(); String lower = name.toLowerCase();
                        if (lower.equals("referer") || lower.equals("referrer")) base.put("referer", h.optString(name));
                        else if (lower.equals("user-agent")) base.put("userAgent", h.optString(name));
                        else if (lower.equals("cookie")) base.put("cookie", h.optString(name));
                    }
                }
            }
        } catch (JSONException ignored) {}
        start(base);
    }

    private JSONObject createResumeReq(String id) {
        File folder = getDownloadFolder(id);
        File reqFile = new File(folder, "req.json");
        if (reqFile.exists()) {
            try (BufferedReader r = new BufferedReader(new FileReader(reqFile))) {
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = r.readLine()) != null) {
                    sb.append(line);
                }
                JSONObject savedReq = new JSONObject(sb.toString());
                if (!savedReq.optString("url", "").isEmpty()) {
                    savedReq.put("id", id);
                    return savedReq;
                }
            } catch (Exception ignored) {}
        }
        DownloadManifest manifest = DownloadManifest.load(folder);
        if (manifest != null) {
            JSONObject req = new JSONObject();
            try {
                req.put("id", id);
                req.put("title", manifest.title);
                req.put("poster", manifest.poster);
                req.put("label", manifest.label);
                req.put("container", manifest.container);
                req.put("hasAudio", manifest.hasAudio);
                req.put("estBytes", manifest.estBytes);
            } catch (JSONException ignored) {}
            return req;
        }
        return new JSONObject();
    }

    public JSONArray list() {
        File baseDir = getBaseDownloadsDir();
        JSONArray array = new JSONArray();
        if (baseDir != null && baseDir.exists()) {
            File[] folders = baseDir.listFiles(File::isDirectory);
            if (folders != null) {
                for (File folder : folders) {
                    DownloadManifest manifest = DownloadManifest.load(folder);
                    if (manifest != null) {
                        JSONObject json = manifest.toJson();
                        if ("downloading".equals(manifest.status)) {
                            try {
                                json.put("status", "paused");
                            } catch (JSONException ignored) {}
                        }
                        array.put(json);
                    }
                }
            }
        }
        return array;
    }

    public static File getDownloadsRoot(Context context) {
        File external = context.getExternalFilesDir(Environment.DIRECTORY_MOVIES);
        File base = external != null ? new File(external, "downloads") : new File(context.getFilesDir(), "downloads");
        if (!base.exists()) {
            base.mkdirs();
        }
        return base;
    }

    public static File getDownloadFolder(Context context, String id) {
        return new File(getDownloadsRoot(context), id);
    }

    private File getBaseDownloadsDir() {
        return getDownloadsRoot(context);
    }

    private File getDownloadFolder(String id) {
        return getDownloadFolder(context, id);
    }

    private static boolean hasRemuxInputs(File folder) {
        File video = new File(folder, "video.mp4");
        File audio = new File(folder, "audio.mp4");
        return video.exists() && video.length() > 0 && audio.exists() && audio.length() > 0;
    }

    private void runDownload(String id, JSONObject req) {
        File folder = getDownloadFolder(id);
        if (!folder.exists()) {
            folder.mkdirs();
        }
        File reqFile = new File(folder, "req.json");
        if (!req.optString("url", "").isEmpty() && (req.has("quality") || !reqFile.exists())) {
            try (FileWriter w = new FileWriter(reqFile)) { w.write(req.toString()); } catch (Exception ignored) {}
        }

        DownloadManifest manifest = DownloadManifest.load(folder);
        boolean isResume = manifest != null && manifest.status != null && !manifest.status.equals("queued");

        if (!isResume) {
            manifest = new DownloadManifest();
            manifest.id = id;
            manifest.title = req.optString("title", "");
            manifest.poster = req.optString("poster", "");
            manifest.label = req.optString("label", "");
            manifest.container = req.optString("container", "ts");
            manifest.hasAudio = req.optBoolean("hasAudio", false);
            manifest.estBytes = req.optLong("estBytes", -1);
            manifest.createdAt = System.currentTimeMillis();
            manifest.updatedAt = System.currentTimeMillis();
            manifest.status = "queued";
            manifest.path = req.optString("url", "");
        }

        if (req.has("tmdbId") && !req.isNull("tmdbId")) {
            manifest.tmdbId = req.optInt("tmdbId");
        }
        if (req.has("season") && !req.isNull("season")) {
            manifest.season = req.optInt("season");
        }
        if (req.has("episode") && !req.isNull("episode")) {
            manifest.episode = req.optInt("episode");
        }
        if ((manifest.title == null || manifest.title.isEmpty()) && req.has("title")) {
            manifest.title = req.optString("title", "");
        }

        boolean remuxDirect = isResume && "failed".equals(manifest.status) && hasRemuxInputs(folder);

        if (!remuxDirect && !checkSpace(folder, manifest.estBytes)) {
            manifest.status = "failed";
            manifest.errorCode = "NO_SPACE";
            manifest.error = "Insufficient storage space";
            manifest.save(folder);
            notifyError(id, "NO_SPACE", "Insufficient storage space");
            return;
        }

        String qualityUrl = req.optString("url", "");
        if (!remuxDirect && qualityUrl.isEmpty()) {
            boolean expired = isResume;
            manifest.status = "failed";
            manifest.errorCode = expired ? "EXPIRED" : "INVALID";
            manifest.error = expired ? "Stream expired or access denied" : "Missing quality URL";
            manifest.save(folder);
            notifyError(id, manifest.errorCode, manifest.error);
            return;
        }

        manifest.status = "downloading";
        manifest.updatedAt = System.currentTimeMillis();
        manifest.save(folder);

        DownloadTask task = new DownloadTask(id, folder, manifest, qualityUrl, req, remuxDirect);
        activeTasks.put(id, task);
        notifyStarted(id);
        task.run();
        activeTasks.remove(id);
    }

    private boolean checkSpace(File folder, long estBytes) {
        if (estBytes <= 0) return true;
        try {
            StatFs stat = new StatFs(folder.getAbsolutePath());
            long freeBytes = stat.getAvailableBytes();
            long required = Math.round(estBytes * 1.1);
            return freeBytes >= required;
        } catch (Exception e) {
            return true;
        }
    }

    private void deleteFolder(File folder) {
        if (folder != null && folder.exists()) {
            File[] files = folder.listFiles();
            if (files != null) {
                for (File f : files) {
                    if (f.isDirectory()) {
                        deleteFolder(f);
                    } else {
                        f.delete();
                    }
                }
            }
            folder.delete();
        }
    }

    private void notifyStarted(String id) {
        if (listener != null) {
            listener.onStarted(id);
        }
    }

    private void notifyProgress(String id, int percent, long bytesDone, long totalBytes, long speedBps, int segDone, int segTotal, long etaSec) {
        if (listener != null) {
            JSONObject p = new JSONObject();
            try {
                p.put("id", id);
                p.put("percent", percent);
                p.put("bytesDone", bytesDone);
                p.put("totalBytes", totalBytes);
                p.put("speedBps", speedBps);
                p.put("segDone", segDone);
                p.put("segTotal", segTotal);
                p.put("etaSec", etaSec);
            } catch (JSONException ignored) {}
            listener.onProgress(p);
        }
    }

    private void notifyPaused(String id) {
        if (listener != null) {
            listener.onPaused(id);
        }
    }

    private void notifyComplete(String id, String path, long size) {
        if (listener != null) {
            listener.onComplete(id, path, size);
        }
    }

    private void notifyError(String id, String code, String msg) {
        if (listener != null) {
            listener.onError(id, code, msg);
        }
    }

    private class DownloadTask {
        private final String id;
        private final File folder;
        private final DownloadManifest manifest;
        private final String qualityUrl;
        private final JSONObject originalReq;
        private final boolean remuxDirect;
        private String audioUrl;
        private final AtomicBoolean paused = new AtomicBoolean(false);
        private final AtomicBoolean cancelled = new AtomicBoolean(false);
        private final AtomicBoolean aborted = new AtomicBoolean(false);
        private final AtomicBoolean authLimitReached = new AtomicBoolean(false);
        private final AtomicBoolean recoveredOnce = new AtomicBoolean(false);
        private final AtomicBoolean expiredEmitted = new AtomicBoolean(false);
        private final AtomicBoolean offlineGaveUp = new AtomicBoolean(false);
        private final AtomicInteger consecutiveAuthErrors = new AtomicInteger(0);
        private final Set<Integer> failedSegs = Collections.synchronizedSet(new HashSet<Integer>());
        private Future<?> downloadFuture;
        private long[] lastProgressBytesRef;
        private long[] lastProgressTimeRef;
        private long[] speedWindowBytes;
        private int[] speedWindowIndex;
        private volatile long lastSpeedBps = 0;
        private volatile String lastIoExClass = "";
        private final AtomicBoolean firstSegmentLogged = new AtomicBoolean(false);
        private Semaphore segmentSemaphore;
        private final AtomicInteger activePermits = new AtomicInteger(WORKER_THREADS);
        private final AtomicInteger consecutiveSuccesses = new AtomicInteger(0);
        private final AtomicInteger timeoutEvents = new AtomicInteger(0);
        private final AtomicInteger timeoutFailuresSinceLastSuccess = new AtomicInteger(0);
        private volatile long lastSuccessMs = 0;
        private long downloadStartMs = 0;
        private long lastProgressTime = 0;
        private long lastProgressBytes = 0;

        DownloadTask(String id, File folder, DownloadManifest manifest, String qualityUrl, JSONObject originalReq, boolean remuxDirect) {
            this.id = id;
            this.folder = folder;
            this.manifest = manifest;
            this.qualityUrl = qualityUrl;
            this.originalReq = originalReq;
            this.remuxDirect = remuxDirect;
            JSONObject q = originalReq.optJSONObject("quality");
            if (q != null) {
                try {
                    this.audioUrl = q.getString("audioUrl");
                } catch (JSONException ignored) {}
            }
        }

        // Stage 1B: block until the device is online (up to NETWORK_WAIT_MS).
        // False = a stop flag (cancelled/paused/aborted) fired, or still offline at timeout.
        private boolean waitOnline() {
            return NetUtil.waitForNetwork(context, NETWORK_WAIT_MS, cancelled, paused, aborted, offlineGaveUp);
        }

        void pause() {
            paused.set(true);
            HttpUtil.disconnectAll();
            manifest.status = "paused";
            manifest.updatedAt = System.currentTimeMillis();
            manifest.save(folder);
            notifyPaused(id);
        }

        void resume(JSONObject newReq) {
            paused.set(false);
            if (speedWindowBytes != null) {
                synchronized (manifest) {
                    java.util.Arrays.fill(speedWindowBytes, 0);
                    speedWindowIndex[0] = 0;
                    lastProgressBytesRef[0] = manifest.bytesDone;
                    lastProgressTimeRef[0] = System.currentTimeMillis();
                }
            }
            Log.d("Downloader", "Download resumed: " + id);
            manifest.status = "downloading";
            manifest.updatedAt = System.currentTimeMillis();
            manifest.save(folder);
            if (downloadFuture == null || downloadFuture.isDone()) {
                downloadFuture = executor.submit(() -> downloadSegments(audioUrl));
            }
        }

        void cancel() {
            cancelled.set(true);
            paused.set(true);
            HttpUtil.disconnectAll();
        }

        void run() {
            if (remuxDirect) {
                Log.d("Downloader", "Remux direct retry " + id + " (skipping download)");
                complete();
                return;
            }
            String referer = originalReq.optString("referer", "");
            String ua = originalReq.optString("userAgent", "");
            String cookie = originalReq.optString("cookie", "");

            Map<String, String> headers = HttpUtil.buildHeaders(ua, referer, null, cookie);

            if (!waitOnline()) {
                if (cancelled.get() || paused.get() || aborted.get()) return;
                offlineGaveUp.set(true);
                fail("NETWORK", "Failed to fetch playlist: no network");
                return;
            }

            HttpUtil.Result result = HttpUtil.fetchText(qualityUrl, headers);
            if (result.code != 200) {
                if (paused.get() || cancelled.get()) return;
                if (result.code == 401 || result.code == 403 || result.code == 410) {
                    fail("EXPIRED", "Stream expired or access denied");
                } else {
                    fail("NETWORK", "Failed to fetch playlist: HTTP " + result.code);
                }
                return;
            }

            PlaylistParser.Parsed parsed = PlaylistParser.parseMedia(result.body, qualityUrl);
            if (parsed.keyMethod != null && !"NONE".equalsIgnoreCase(parsed.keyMethod)) {
                fail("ENCRYPTED", "Encrypted streams not supported");
                return;
            }
            if (!parsed.endList) {
                fail("LIVE", "Live streams not supported");
                return;
            }
            if (parsed.hasByteRange) {
                fail("UNSUPPORTED", "Byte range segments not supported");
                return;
            }

            manifest.segTotal = parsed.segmentUrls.size();
            if (!"fmp4".equals(manifest.container)) {
                manifest.container = parsed.container;
            }
            if (manifest.estBytes <= 0 && parsed.totalDuration > 0) {
                long bw = originalReq.optLong("bandwidth", 0);
                if (bw > 0) {
                    manifest.estBytes = Math.round((bw * parsed.totalDuration) / 8.0);
                }
            }

            if (audioUrl != null && !audioUrl.isEmpty()) {
                manifest.hasAudio = true;
                manifest.audioSegTotal = 0;
                manifest.audioSegDone = 0;
            }
            manifest.updatedAt = System.currentTimeMillis();
            manifest.save(folder);

            downloadSegments(audioUrl);
        }

        private void downloadSegments(String audioUrl) {
            String referer = originalReq.optString("referer", "");
            String ua = originalReq.optString("userAgent", "");
            String cookie = originalReq.optString("cookie", "");
            Map<String, String> headers = HttpUtil.buildHeaders(ua, referer, null, cookie);

            if (manifest.initUrl == null && manifest.path != null && !manifest.path.isEmpty()) {
                manifest.initUrl = originalReq.optString("initUrl", "");
            }

            if (!waitOnline()) {
                if (cancelled.get() || paused.get() || aborted.get()) return;
                offlineGaveUp.set(true);
                fail("NETWORK", "Failed to fetch playlist: no network");
                return;
            }

            HttpUtil.Result playlistResult = HttpUtil.fetchText(qualityUrl, headers);
            if (playlistResult.code != 200) {
                if (paused.get() || cancelled.get()) return;
                if (playlistResult.code == 401 || playlistResult.code == 403 || playlistResult.code == 410) {
                    fail("EXPIRED", "Stream expired or access denied");
                } else {
                    fail("NETWORK", "Failed to fetch playlist: HTTP " + playlistResult.code);
                }
                return;
            }
            PlaylistParser.Parsed parsed = PlaylistParser.parseMedia(playlistResult.body, qualityUrl);
            parsedSegmentUrls = parsed.segmentUrls;

            String requestedInit = originalReq.optString("initUrl", "");
            boolean initFromPlaylist = requestedInit.isEmpty()
                    && parsed.initUrl != null && !parsed.initUrl.isEmpty();
            if (initFromPlaylist) {
                manifest.initUrl = parsed.initUrl;
                manifest.container = "fmp4";
                manifest.updatedAt = System.currentTimeMillis();
                manifest.save(folder);
            }
            Log.d("Downloader", "INIT from playlist=" + initFromPlaylist);

            final File[] audioDirRef = {null};
            final Object[] audioSegmentUrlsRef = {null};
            final String[] audioInitUrlRef = {null};

            if (audioUrl != null && !audioUrl.isEmpty()) {
                HttpUtil.Result audioResult = HttpUtil.fetchText(audioUrl, headers);
                if (audioResult.code != 200) {
                    if (paused.get() || cancelled.get()) return;
                    if (audioResult.code == 401 || audioResult.code == 403 || audioResult.code == 410) {
                        fail("EXPIRED", "Stream expired or access denied");
                    } else {
                        fail("AUDIO_NETWORK", "Failed to fetch audio playlist: HTTP " + audioResult.code);
                    }
                    return;
                }
                PlaylistParser.Parsed audioParsed = PlaylistParser.parseMedia(audioResult.body, audioUrl);
                if (audioParsed.keyMethod != null && !"NONE".equalsIgnoreCase(audioParsed.keyMethod)) {
                    fail("AUDIO_ENCRYPTED", "Audio stream encrypted");
                    return;
                }
                if (!audioParsed.endList) {
                    fail("AUDIO_LIVE", "Audio stream is live");
                    return;
                }
                if (audioParsed.hasByteRange) {
                    fail("AUDIO_UNSUPPORTED", "Audio byte range not supported");
                    return;
                }
                audioDirRef[0] = new File(folder, "audio");
                if (!audioDirRef[0].exists()) {
                    audioDirRef[0].mkdirs();
                }
                audioSegmentUrlsRef[0] = audioParsed.segmentUrls;
                audioInitUrlRef[0] = audioParsed.initUrl;
                manifest.audioSegTotal = ((List<String>) audioSegmentUrlsRef[0]).size();
                manifest.save(folder);
            }

            int videoSegmentCount = parsed.segmentUrls.size();
            int audioSegmentCount = audioSegmentUrlsRef[0] != null ? ((List<String>) audioSegmentUrlsRef[0]).size() : 0;
            String resolution = originalReq.optString("resolution", "");
            if (resolution.isEmpty()) {
                JSONObject qualityObj = originalReq.optJSONObject("quality");
                if (qualityObj != null) resolution = qualityObj.optString("resolution", "");
            }
            String newSig = manifest.label + "|" + resolution + "|" + videoSegmentCount + "|" + audioSegmentCount + "|" + Math.round(parsed.totalDuration);
            boolean reset = (manifest.sig != null && !manifest.sig.equals(newSig))
                    || (manifest.sig == null && manifest.segTotal > 0 && manifest.segTotal != videoSegmentCount);
            if (reset) {
                clearDownloadArtifacts(folder);
                clearAudioFolder(new File(folder, "audio"));
                manifest.segDone = 0;
                manifest.audioSegDone = 0;
                manifest.bytesDone = 0;
                DownloadLog.log(context, "RESUME_RESET " + (manifest.sig == null ? "null" : manifest.sig) + " -> " + newSig);
            }
            manifest.sig = newSig;
            manifest.segTotal = videoSegmentCount;
            manifest.audioSegTotal = audioSegmentCount;
            manifest.save(folder);

            synchronized (manifest) {
                manifest.segDone = countSegFiles(folder, manifest.segTotal);
                long onDisk = bytesOnDisk(folder);
                if (manifest.hasAudio && audioDirRef[0] != null) {
                    manifest.audioSegDone = countSegFiles(audioDirRef[0], manifest.audioSegTotal);
                    onDisk += bytesOnDisk(audioDirRef[0]);
                } else {
                    manifest.audioSegDone = 0;
                }
                manifest.bytesDone = onDisk;
                manifest.updatedAt = System.currentTimeMillis();
                manifest.save(folder);
            }
            if (!reset) {
                DownloadLog.log(context, "RESUME_KEEP " + manifest.segDone + "/" + manifest.segTotal);
            }

            deletePartFiles(folder);
            if (audioDirRef[0] != null) deletePartFiles(audioDirRef[0]);

            segmentSemaphore = new Semaphore(WORKER_THREADS, true);
            activePermits.set(WORKER_THREADS);
            consecutiveSuccesses.set(0);
            timeoutEvents.set(0);
            ExecutorService workers = Executors.newFixedThreadPool(WORKER_THREADS);
            List<Future<?>> futures = new ArrayList<>();

            final long[] lastProgressBytes = {manifest.bytesDone};
            final long[] lastProgressTime = {System.currentTimeMillis()};
            final long[] speedWindowBytes = new long[5];
            final int[] speedWindowIndex = {0};
            this.lastProgressBytesRef = lastProgressBytes;
            this.lastProgressTimeRef = lastProgressTime;
            this.speedWindowBytes = speedWindowBytes;
            this.speedWindowIndex = speedWindowIndex;

            Runnable progressTask = () -> {
                if (cancelled.get() || paused.get()) return;
                if (!aborted.get() && !offlineGaveUp.get()) {
                    long now = System.currentTimeMillis();
                    if (now - lastSuccessMs > 120000 && timeoutFailuresSinceLastSuccess.get() >= 5) {
                        aborted.set(true);
                        DownloadLog.log(context, "STALLED done=" + manifest.segDone + "/" + manifest.segTotal);
                        fail("STALLED", "Source not responding");
                        return;
                    }
                }
                synchronized (manifest) {
                    long bytesDone = manifest.bytesDone;
                    int segDone = manifest.segDone;
                    int segTotal = manifest.segTotal;
                    int audioSegDone = manifest.audioSegDone;
                    int audioSegTotal = manifest.audioSegTotal;

                    long now = System.currentTimeMillis();
                    long elapsedMs = now - lastProgressTime[0];
                    if (elapsedMs > 0) {
                        long deltaBytes = bytesDone - lastProgressBytes[0];
                        speedWindowBytes[speedWindowIndex[0]] = deltaBytes;
                        speedWindowIndex[0] = (speedWindowIndex[0] + 1) % 5;
                        lastProgressBytes[0] = bytesDone;
                        lastProgressTime[0] = now;
                    }

                    long totalSpeed = 0;
                    for (long b : speedWindowBytes) totalSpeed += b;
                    long speedBps = totalSpeed / 5;
                    lastSpeedBps = speedBps;

                    int totalSegs = segTotal + audioSegTotal;
                    int doneSegs = segDone + audioSegDone;
                    int percent = totalSegs > 0 ? (doneSegs * 100 / totalSegs) : 0;
                    long totalBytes = manifest.estBytes;
                    if (doneSegs >= 3 && totalSegs > 0) {
                        totalBytes = (bytesDone * (long) totalSegs) / doneSegs;
                        manifest.estBytes = totalBytes;
                    }
                    long etaSec = speedBps > 0 && totalBytes > 0 ? (totalBytes - bytesDone) / speedBps : 0;
                    if (etaSec < 0) etaSec = 0;

                    notifyProgress(id, percent, bytesDone, totalBytes, speedBps, doneSegs, totalSegs, etaSec);
                }
            };

            Runnable saveTask = () -> {
                if (!cancelled.get() && !paused.get()) {
                    manifest.updatedAt = System.currentTimeMillis();
                    manifest.save(folder);
                }
            };

            ScheduledFuture<?> progressFuture = timerExecutor.scheduleAtFixedRate(progressTask, PROGRESS_INTERVAL_MS, PROGRESS_INTERVAL_MS, TimeUnit.MILLISECONDS);
            ScheduledFuture<?> saveFuture = timerExecutor.scheduleAtFixedRate(saveTask, SAVE_INTERVAL_MS, SAVE_INTERVAL_MS, TimeUnit.MILLISECONDS);

            try {
                if ("fmp4".equals(manifest.container)) {
                    File initFile = new File(folder, "init.mp4");
                    if (manifest.initUrl == null || manifest.initUrl.isEmpty()) {
                        Log.d("Downloader", "fmp4 without init");
                    } else if (!initFile.exists()) {
                        int initCode = downloadWithRetries(manifest.initUrl, headers, initFile, -1);
                        Log.d("Downloader", "INIT http=" + initCode + " exists=" + initFile.exists()
                                + " len=" + (initFile.exists() ? initFile.length() : 0));
                        if (cancelled.get() || aborted.get()) return;
                        if (initCode < 200 || initCode >= 300 || !initFile.exists() || initFile.length() <= 0) {
                            progressFuture.cancel(false);
                            saveFuture.cancel(false);
                            fail("INIT_MISSING", "Init segment download failed (HTTP " + initCode + ", " + lastIoExClass + ")");
                            return;
                        }
                    }
                }
                if (audioInitUrlRef[0] != null && !audioInitUrlRef[0].isEmpty() && audioDirRef[0] != null) {
                    File audioInitFile = new File(audioDirRef[0], "init.mp4");
                    if (!audioInitFile.exists()) {
                        downloadWithRetries(audioInitUrlRef[0], headers, audioInitFile, -1);
                    }
                }

                downloadStartMs = System.currentTimeMillis();
                lastSuccessMs = downloadStartMs;
                for (int i = 0; i < manifest.segTotal; i++) {
                    if (cancelled.get() || aborted.get()) break;
                    while (paused.get() && !cancelled.get() && !aborted.get()) {
                        Thread.sleep(200);
                    }
                    if (cancelled.get() || aborted.get()) break;

                    File existingVideo = new File(folder, String.format("seg_%05d.seg", i));
                    if (existingVideo.exists() && existingVideo.length() > 0) continue;

                    final int segIndex = i;
                    futures.add(workers.submit(() -> {
                        if (cancelled.get() || aborted.get()) return;
                        String segUrl = parsedSegmentUrls.get(segIndex);
                        File partFile = new File(folder, String.format("seg_%05d.seg.part", segIndex));
                        File finalFile = new File(folder, String.format("seg_%05d.seg", segIndex));
                        if (finalFile.exists() && finalFile.length() > 0) {
                            return;
                        }
                        if (finalFile.exists()) {
                            finalFile.delete();
                        }
                        int code = 0;
                        try {
                            segmentSemaphore.acquire();
                        } catch (InterruptedException ignored) {
                            return;
                        }
                        try {
                            code = downloadWithRetries(segUrl, headers, partFile, segIndex);
                        } finally {
                            segmentSemaphore.release();
                        }
                        int events = timeoutEvents.getAndSet(0);
                        for (int k = 0; k < events; k++) {
                            reducePermit();
                        }
                        if (code >= 200 && code < 300 && finalizeSegment(partFile, finalFile)) {
                            synchronized (manifest) {
                                failedSegs.remove(segIndex);
                                manifest.segDone++;
                                manifest.bytesDone += finalFile.length();
                                manifest.updatedAt = System.currentTimeMillis();
                                onSegCompleted(manifest.segDone, manifest.segTotal);
                            }
                            maybeRestorePermit();
                            lastSuccessMs = System.currentTimeMillis();
                            timeoutFailuresSinceLastSuccess.set(0);
                        } else if (code == 0) {
                            if (!cancelled.get() && !aborted.get()) failedSegs.add(segIndex);
                            partFile.delete();
                            if (events > 0) timeoutFailuresSinceLastSuccess.incrementAndGet();
                        } else if (code == 401 || code == 403 || code == 410) {
                            consecutiveAuthErrors.incrementAndGet();
                            partFile.delete();
                        } else {
                            consecutiveAuthErrors.set(0);
                            partFile.delete();
                        }
                    }));
                }

                if (audioSegmentUrlsRef[0] != null && audioDirRef[0] != null) {
                    final List<String> audioSegUrls = (List<String>) audioSegmentUrlsRef[0];
                    for (int i = 0; i < audioSegUrls.size(); i++) {
                        if (cancelled.get() || aborted.get()) break;
                        while (paused.get() && !cancelled.get() && !aborted.get()) {
                            Thread.sleep(200);
                        }
                        if (cancelled.get() || aborted.get()) break;

                        File existingAudio = new File(audioDirRef[0], String.format("seg_%05d.seg", i));
                        if (existingAudio.exists() && existingAudio.length() > 0) continue;

                        final int segIndex = i;
                        final File audioDir = audioDirRef[0];
                        futures.add(workers.submit(() -> {
                            if (cancelled.get() || aborted.get()) return;
                            String segUrl = audioSegUrls.get(segIndex);
                            File partFile = new File(audioDir, String.format("seg_%05d.seg.part", segIndex));
                            File finalFile = new File(audioDir, String.format("seg_%05d.seg", segIndex));
                            if (finalFile.exists() && finalFile.length() > 0) {
                                return;
                            }
                            if (finalFile.exists()) {
                                finalFile.delete();
                            }
                            int code = 0;
                            try {
                                segmentSemaphore.acquire();
                            } catch (InterruptedException ignored) {
                                return;
                            }
                            try {
                                code = downloadWithRetries(segUrl, headers, partFile, segIndex);
                            } finally {
                                segmentSemaphore.release();
                            }
                            int events = timeoutEvents.getAndSet(0);
                            for (int k = 0; k < events; k++) {
                                reducePermit();
                            }
                            if (code >= 200 && code < 300 && finalizeSegment(partFile, finalFile)) {
                                synchronized (manifest) {
                                    failedSegs.remove(-(segIndex + 1));
                                    manifest.audioSegDone++;
                                    manifest.bytesDone += finalFile.length();
                                    manifest.updatedAt = System.currentTimeMillis();
                                    onSegCompleted(manifest.segDone + manifest.audioSegDone, manifest.segTotal + manifest.audioSegTotal);
                                }
                                maybeRestorePermit();
                                lastSuccessMs = System.currentTimeMillis();
                                timeoutFailuresSinceLastSuccess.set(0);
                            } else if (code == 0) {
                                if (!cancelled.get() && !aborted.get()) failedSegs.add(-(segIndex + 1));
                                partFile.delete();
                                if (events > 0) timeoutFailuresSinceLastSuccess.incrementAndGet();
                            } else if (code == 401 || code == 403 || code == 410) {
                                consecutiveAuthErrors.incrementAndGet();
                                partFile.delete();
                            } else {
                                consecutiveAuthErrors.set(0);
                                partFile.delete();
                            }
                        }));
                    }
                }

                for (Future<?> f : futures) {
                    try {
                        f.get();
                    } catch (Exception ignored) {}
                }

                workers.shutdown();
                workers.awaitTermination(1, TimeUnit.HOURS);

                if (!cancelled.get()) {
                    if (authLimitReached.get() && recoveredOnce.compareAndSet(false, true)) {
                        aborted.set(false);
                        consecutiveAuthErrors.set(0);
                        authLimitReached.set(false);
                        boolean ok = refetchPlaylists(headers, audioSegmentUrlsRef, audioDirRef);
                        int missingNow = countMissingSegments(audioDirRef);
                        Log.d("Downloader", "RECOVER playlist refetch " + (ok ? "ok" : "fail") + " missing=" + missingNow);
                        if (!ok) {
                            failExpiredOnce();
                            return;
                        }
                    }
                    for (int pass = 0; pass < 4 && !aborted.get() && !offlineGaveUp.get(); pass++) {
                        boolean anyMissing = false;
                        for (int i = 0; i < manifest.segTotal && !cancelled.get() && !aborted.get(); i++) {
                            File f = new File(folder, String.format("seg_%05d.seg", i));
                            if (f.exists() && f.length() > 0) continue;
                            anyMissing = true;
                            if (parsedSegmentUrls != null && i < parsedSegmentUrls.size()) {
                                fetchInto(parsedSegmentUrls.get(i), headers, folder, i);
                            }
                        }
                        if (audioDirRef[0] != null && audioSegmentUrlsRef[0] != null) {
                            final List<String> audioUrls = (List<String>) audioSegmentUrlsRef[0];
                            for (int i = 0; i < audioUrls.size() && !cancelled.get() && !aborted.get(); i++) {
                                File f = new File(audioDirRef[0], String.format("seg_%05d.seg", i));
                                if (f.exists() && f.length() > 0) continue;
                                anyMissing = true;
                                fetchInto(audioUrls.get(i), headers, audioDirRef[0], i);
                            }
                        }
                        if (!anyMissing) break;
                        if (pass < 3 && !aborted.get() && !offlineGaveUp.get()) {
                            long coolOffEnd = System.currentTimeMillis() + 5000;
                            while (System.currentTimeMillis() < coolOffEnd && !cancelled.get() && !aborted.get() && !paused.get()) {
                                try { Thread.sleep(500); } catch (InterruptedException ignored) {}
                            }
                        }
                    }
                    synchronized (manifest) {
                        manifest.segDone = countSegFiles(folder, manifest.segTotal);
                        if (manifest.hasAudio) {
                            manifest.audioSegDone = countSegFiles(new File(folder, "audio"), manifest.audioSegTotal);
                        }
                        manifest.updatedAt = System.currentTimeMillis();
                        manifest.save(folder);
                    }
                    if (authLimitReached.get()) {
                        failExpiredOnce();
                        return;
                    }
                }

                progressFuture.cancel(false);
                saveFuture.cancel(false);

                int missing = (manifest.segTotal - manifest.segDone)
                        + (manifest.hasAudio ? manifest.audioSegTotal - manifest.audioSegDone : 0);
                boolean videoDone = manifest.segDone == manifest.segTotal;
                boolean audioDone = !manifest.hasAudio || manifest.audioSegDone == manifest.audioSegTotal;
                if (!cancelled.get() && !aborted.get() && videoDone && audioDone) {
                    complete();
                } else if (cancelled.get()) {
                    manifest.status = "failed";
                    manifest.errorCode = "CANCELLED";
                    manifest.error = "Download cancelled";
                    manifest.save(folder);
                } else if (!aborted.get()) {
                    if (offlineGaveUp.get()) {
                        fail("NETWORK", "Connection lost. Tap Resume to continue.");
                    } else {
                        fail("INCOMPLETE", "Incomplete: " + Math.max(missing, 1) + " segments missing");
                    }
                }

            } catch (Exception e) {
                DownloadLog.log(context, "EXC " + e.getClass().getName() + ": " + e.getMessage() + " @ " + (e.getStackTrace().length > 0 ? e.getStackTrace()[0].toString() : "?"));
                progressFuture.cancel(false);
                saveFuture.cancel(false);
                if (!aborted.get() && !expiredEmitted.get()) {
                    fail("NETWORK", e.getMessage());
                }
            } finally {
                workers.shutdownNow();
            }
        }

        private List<String> parsedSegmentUrls;

        private void sleepUnlessStopped(long ms) {
            long end = System.currentTimeMillis() + ms;
            while (System.currentTimeMillis() < end) {
                if (paused.get() || cancelled.get() || aborted.get()) return;
                try { Thread.sleep(200); } catch (InterruptedException ignored) {}
            }
        }

        private int downloadWithRetries(String url, Map<String, String> headers, File dest, int segIndex) {
            String host = hostOnly(url);
            for (int attempt = 0; attempt <= MAX_RETRIES; attempt++) {
                if (offlineGaveUp.get()) {
                    DownloadLog.log(context, "return 0 offlineGaveUp");
                    return 0;
                }
                if (cancelled.get() || aborted.get()) {
                    DownloadLog.log(context, "return 0 cancelled");
                    return 0;
                }
                boolean online = waitOnline();
                if (!online) {
                    if (paused.get() && !cancelled.get() && !aborted.get()) {
                        // paused: the wait-loop below blocks until resume
                    } else {
                        if (!cancelled.get() && !paused.get() && !aborted.get() && !offlineGaveUp.get()) {
                            offlineGaveUp.set(true);
                        }
                        DownloadLog.log(context, "return 0 waitOnline false");
                        return 0;
                    }
                }
                while (paused.get() && !cancelled.get() && !aborted.get()) {
                    try { Thread.sleep(200); } catch (InterruptedException ignored) {}
                }
                if (cancelled.get() || aborted.get()) {
                    DownloadLog.log(context, "return 0 cancelled");
                    return 0;
                }

                try {
                    dest.delete();
                    AtomicLong bytes = new AtomicLong(0);
                    AtomicLong contentLength = new AtomicLong(-1);
                    int code = HttpUtil.downloadToFile(url, headers, dest, cancelled, paused, bytes, contentLength);
                    if (code < 200 || code >= 300) DownloadLog.log(context, "code=" + code);
                    if (code >= 200 && code < 300) {
                        long written = dest.length();
                        long expected = contentLength.get();
                        boolean complete = expected >= 0 ? (written == expected && written > 0) : written > 0;
                        if (complete) {
                            consecutiveAuthErrors.set(0);
                            if (segIndex >= 0 && firstSegmentLogged.compareAndSet(false, true)) {
                                Log.d("Downloader", "SEG first ok idx=" + segIndex + " bytes=" + bytes.get() + " ms=" + (System.currentTimeMillis() - downloadStartMs));
                            }
                            return code;
                        }
                        if (segIndex >= 0 && !aborted.get()) Log.d("Downloader", "SEG short idx=" + segIndex + " bytes=" + written + " expected=" + expected + " attempt=" + attempt);
                        dest.delete();
                    }
                    if (segIndex >= 0 && !aborted.get()) Log.d("Downloader", "SEG fail idx=" + segIndex + " http=" + code + " attempt=" + attempt + " host=" + host);
                    dest.delete();
                    if (code == 401 || code == 403 || code == 410) {
                        int count = consecutiveAuthErrors.incrementAndGet();
                        if (count >= CONSECUTIVE_AUTH_ERRORS_LIMIT) {
                            authLimitReached.set(true);
                            aborted.set(true);
                            HttpUtil.disconnectAll();
                            return code;
                        }
                    }
                    if (attempt < MAX_RETRIES) {
                        sleepUnlessStopped(RETRY_DELAYS_MS[attempt]);
                    }
                } catch (HttpUtil.PausedException e) {
                    dest.delete();
                    attempt--;
                    while (paused.get() && !cancelled.get() && !aborted.get()) {
                        try { Thread.sleep(200); } catch (InterruptedException ignored) {}
                    }
                } catch (IOException e) {
                    lastIoExClass = e.getClass().getSimpleName();
                     dest.delete();
                     DownloadLog.log(context, "IOEx " + e.getClass().getName() + ": " + e.getMessage());
                     if (cancelled.get() || aborted.get()) {
                         DownloadLog.log(context, "return 0 cancelled");
                         return 0;
                     }
                     if (paused.get()) {
                         attempt--;
                         continue;
                     }
                     if (segIndex >= 0 && !aborted.get()) Log.d("Downloader", "SEG error idx=" + segIndex + " attempt=" + attempt + " " + e.getClass().getSimpleName() + " " + e.getMessage());
                     if (e instanceof SocketTimeoutException && segIndex >= 0) {
                         timeoutEvents.incrementAndGet();
                     }
                     if (attempt < MAX_RETRIES) {
                         sleepUnlessStopped(RETRY_DELAYS_MS[attempt]);
                     }
                 }
             }
            DownloadLog.log(context, "return 0 retries exhausted");
            return 0;
        }

        private void reducePermit() {
            while (true) {
                int current = activePermits.get();
                if (current <= 1) return;
                if (activePermits.compareAndSet(current, current - 1)) {
                    try {
                        segmentSemaphore.acquire();
                    } catch (InterruptedException ignored) {
                        return;
                    }
                    consecutiveSuccesses.set(0);
                    DownloadLog.log(context, "ADAPT permits=" + activePermits.get());
                    return;
                }
            }
        }

        private void maybeRestorePermit() {
            int s = consecutiveSuccesses.incrementAndGet();
            if (s >= 10) {
                consecutiveSuccesses.set(0);
                while (true) {
                    int current = activePermits.get();
                    if (current >= WORKER_THREADS) return;
                    if (activePermits.compareAndSet(current, current + 1)) {
                        segmentSemaphore.release();
                        DownloadLog.log(context, "ADAPT permits=" + activePermits.get());
                        return;
                    }
                }
            }
        }

        private int countMissingSegments(File[] audioDirRef) {
            int missing = 0;
            for (int i = 0; i < manifest.segTotal; i++) {
                File f = new File(folder, String.format("seg_%05d.seg", i));
                if (!f.exists() || f.length() <= 0) missing++;
            }
            if (manifest.hasAudio && audioDirRef[0] != null) {
                for (int i = 0; i < manifest.audioSegTotal; i++) {
                    File f = new File(audioDirRef[0], String.format("seg_%05d.seg", i));
                    if (!f.exists() || f.length() <= 0) missing++;
                }
            }
            return missing;
        }

        private boolean refetchPlaylists(Map<String, String> headers, Object[] audioUrlsRef, File[] audioDirRef) {
            try {
                HttpUtil.Result video = HttpUtil.fetchText(qualityUrl, headers);
                if (video == null || video.code != 200) {
                    return false;
                }
                PlaylistParser.Parsed parsed = PlaylistParser.parseMedia(video.body, qualityUrl);
                if (parsed.segmentUrls.isEmpty()) {
                    return false;
                }
                parsedSegmentUrls = parsed.segmentUrls;
                synchronized (manifest) {
                    manifest.segTotal = parsed.segmentUrls.size();
                }
                if (audioUrl != null && !audioUrl.isEmpty() && audioDirRef[0] != null) {
                    HttpUtil.Result audio = HttpUtil.fetchText(audioUrl, headers);
                    if (audio == null || audio.code != 200) {
                        return false;
                    }
                    PlaylistParser.Parsed audioParsed = PlaylistParser.parseMedia(audio.body, audioUrl);
                    if (audioParsed.segmentUrls.isEmpty()) {
                        return false;
                    }
                    audioUrlsRef[0] = audioParsed.segmentUrls;
                    synchronized (manifest) {
                        manifest.hasAudio = true;
                        manifest.audioSegTotal = audioParsed.segmentUrls.size();
                    }
                }
                manifest.updatedAt = System.currentTimeMillis();
                manifest.save(folder);
                return true;
            } catch (Exception e) {
                Log.d("Downloader", "RECOVER playlist refetch exception " + e.getMessage());
                return false;
            }
        }

        private void failExpiredOnce() {
            if (!expiredEmitted.compareAndSet(false, true)) {
                return;
            }
            aborted.set(true);
            HttpUtil.disconnectAll();
            fail("EXPIRED", "Stream expired or access denied");
            executor.shutdownNow();
        }

        private boolean fetchInto(String url, Map<String, String> headers, File dir, int index) {
            File partFile = new File(dir, String.format("seg_%05d.seg.part", index));
            File finalFile = new File(dir, String.format("seg_%05d.seg", index));
            int code = downloadWithRetries(url, headers, partFile, index);
            if (code >= 200 && code < 300 && finalizeSegment(partFile, finalFile)) {
                failedSegs.remove(index);
                failedSegs.remove(-(index + 1));
                return true;
            }
            partFile.delete();
            return false;
        }

        private void clearDownloadArtifacts(File dir) {
            File[] files = dir.listFiles();
            if (files == null) return;
            for (File f : files) {
                if (!f.isFile()) continue;
                String name = f.getName();
                boolean segment = name.startsWith("seg_") && (name.endsWith(".seg") || name.endsWith(".seg.part"));
                if (segment || name.equals("init.mp4") || name.equals("audio.mp4")) f.delete();
            }
        }

        private void clearAudioFolder(File dir) {
            if (dir == null || !dir.exists()) return;
            File[] files = dir.listFiles();
            if (files == null) return;
            for (File f : files) {
                if (f.isDirectory()) deleteFolder(f);
                else f.delete();
            }
        }

        private boolean finalizeSegment(File partFile, File finalFile) {
            if (partFile == null || finalFile == null) return false;
            if (!partFile.exists() || partFile.length() <= 0) return false;
            return partFile.renameTo(finalFile);
        }

        private void deletePartFiles(File dir) {
            if (dir == null || !dir.exists()) return;
            File[] files = dir.listFiles();
            if (files == null) return;
            for (File f : files) {
                String name = f.getName();
                if (name.startsWith("seg_") && name.endsWith(".seg.part")) f.delete();
            }
        }

        private int countSegFiles(File dir, int total) {
            int count = 0;
            for (int i = 0; i < total; i++) {
                File f = new File(dir, String.format("seg_%05d.seg", i));
                if (f.exists() && f.length() > 0) count++;
            }
            return count;
        }

        private long bytesOnDisk(File dir) {
            long total = 0;
            File[] files = dir.listFiles();
            if (files != null) {
                for (File f : files) {
                    String name = f.getName();
                    if (f.isFile() && name.startsWith("seg_") && name.endsWith(".seg")) {
                        total += f.length();
                    }
                }
            }
            return total;
        }

        private String hostOnly(String url) {
            try { return new java.net.URL(url).getHost(); } catch (Exception e) { return ""; }
        }

        private void onSegCompleted(int done, int total) {
            if (done > 0 && done % 10 == 0) {
                Log.d("Downloader", "SEGS done=" + done + "/" + total + " bytes=" + manifest.bytesDone + " speedBps=" + lastSpeedBps);
            }
        }

        private void complete() {
            Log.d("Downloader", "Finalize start " + id + " container=" + manifest.container);

            String referer = originalReq.optString("referer", "");
            String ua = originalReq.optString("userAgent", "");
            String cookie = originalReq.optString("cookie", "");
            Map<String, String> headers = HttpUtil.buildHeaders(ua, referer, null, cookie);

            PowerManager.WakeLock wakeLock = null;
            try {
                PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "DownloadEngine::Finalize");
                    wakeLock.acquire();
                }
                Finalizer.run(folder, manifest, manifest.segTotal, manifest.audioSegTotal, listener, context);
            } catch (Exception e) {
                String message = e.getMessage() != null ? e.getMessage() : "Finalize failed";
                String code = message.startsWith("Incomplete") ? "INCOMPLETE" : "MUX_FAILED";
                manifest.status = "failed";
                manifest.errorCode = code;
                manifest.error = message;
                manifest.updatedAt = System.currentTimeMillis();
                manifest.save(folder);
                notifyError(id, code, message);
                Log.d("Downloader", "Finalize end " + id + " container=" + manifest.container);
                return;
            } finally {
                if (wakeLock != null && wakeLock.isHeld()) {
                    wakeLock.release();
                }
            }

            Log.d("Downloader", "Finalize end " + id + " container=" + manifest.container);

            if ("failed".equals(manifest.status)) {
                return;
            }

            File outFile = (manifest.path != null && !manifest.path.isEmpty()) ? new File(manifest.path) : new File(folder, "movie.mp4");
            if (!outFile.exists() || outFile.length() <= 0) {
                manifest.status = "failed";
                manifest.errorCode = "FINALIZE_EMPTY";
                manifest.error = "Output file is empty or missing";
                manifest.updatedAt = System.currentTimeMillis();
                manifest.save(folder);
                notifyError(id, "FINALIZE_EMPTY", "Output file is empty or missing");
                return;
            }

            notifyComplete(id, outFile.getAbsolutePath(), manifest.size);
        }

        private void fail(String code, String msg) {
            DownloadLog.log(context, "FAIL " + code + " " + msg);
            manifest.status = "failed";
            manifest.errorCode = code;
            manifest.error = msg;
            manifest.updatedAt = System.currentTimeMillis();
            manifest.save(folder);
            notifyError(id, code, msg);
        }
    }
}