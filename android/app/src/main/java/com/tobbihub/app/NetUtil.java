package com.tobbihub.app;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;

import java.util.concurrent.atomic.AtomicBoolean;

public final class NetUtil {
    private NetUtil() {}

    private static ConnectivityManager manager(Context context) {
        return (ConnectivityManager) context.getApplicationContext()
                .getSystemService(Context.CONNECTIVITY_SERVICE);
    }

    /** True when an active network with internet capability exists. Unknown = true (never block). */
    public static boolean isOnline(Context context) {
        try {
            ConnectivityManager cm = manager(context);
            if (cm == null) return true;
            Network network = cm.getActiveNetwork();
            if (network == null) return false;
            NetworkCapabilities caps = cm.getNetworkCapabilities(network);
            return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
        } catch (Exception e) {
            return true;
        }
    }

    /** True when the active network is not metered (Wi-Fi or similar). Unknown = true. */
    public static boolean isUnmetered(Context context) {
        try {
            ConnectivityManager cm = manager(context);
            if (cm == null) return true;
            return !cm.isActiveNetworkMetered();
        } catch (Exception e) {
            return true;
        }
    }

    /**
     * Blocks until online. Returns true when online. Returns false when maxWaitMs passes
     * or any stop flag (pause, cancel, aborted) becomes true. Does not throw.
     */
    public static boolean waitForNetwork(Context context, long maxWaitMs, AtomicBoolean... stop) {
        long deadline = System.currentTimeMillis() + maxWaitMs;
        while (!isOnline(context)) {
            for (AtomicBoolean flag : stop) {
                if (flag != null && flag.get()) return false;
            }
            if (System.currentTimeMillis() > deadline) return false;
            try {
                Thread.sleep(1000);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                return false;
            }
        }
        return true;
    }
}
