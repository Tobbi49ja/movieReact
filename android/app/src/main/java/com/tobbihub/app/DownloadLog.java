package com.tobbihub.app;

import android.content.Context;
import java.io.File;
import java.io.FileWriter;

public final class DownloadLog {
    private DownloadLog() {}

    public static synchronized void log(Context ctx, String msg) {
        try {
            File root = ctx.getExternalFilesDir(null);
            if (root == null) return;
            File file = new File(root, "downloader.log");
            if (file.exists() && file.length() > 512 * 1024) {
                File rotated = new File(root, "downloader.log.1");
                if (rotated.exists()) rotated.delete();
                file.renameTo(rotated);
            }
            try (FileWriter w = new FileWriter(file, true)) {
                w.write(System.currentTimeMillis() + " " + msg + "\n");
            }
        } catch (Exception ignored) {}
    }
}
