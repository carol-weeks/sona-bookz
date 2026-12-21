/*
 * Book Adventures With Sona for Android: tells Android a book is playing (a "media playback" foreground
 * service with a Now playing notification), so the phone keeps the book going with the
 * screen off or while you use other apps. The book itself plays in the app's WebView.
 * Copyright (C) 2026 Carol and Josh (jhdrummer3). GNU AGPL v3 or later.
 */
package com.carolweeks.sonabookz;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

public class PlaybackService extends Service {
    static final String CHANNEL = "playing";
    static final int ID = 1;
    static final String ACTION_UPDATE = "com.carolweeks.sonabookz.UPDATE";
    static final String ACTION_TOGGLE = "com.carolweeks.sonabookz.TOGGLE";

    private PowerManager.WakeLock wake;
    private WifiManager.WifiLock wifi;

    /** Show what is playing, or that it is paused. stop = take the notification away. */
    static void update(Context c, boolean playing, String title, String detail, boolean stop) {
        Intent i = new Intent(c, PlaybackService.class).setAction(ACTION_UPDATE)
                .putExtra("playing", playing).putExtra("title", title).putExtra("detail", detail).putExtra("stop", stop);
        try {
            if (playing && Build.VERSION.SDK_INT >= 26) c.startForegroundService(i);
            else c.startService(i);
        } catch (RuntimeException e) {
            // Android may refuse while the app is in the background; the book still plays.
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Now playing", NotificationManager.IMPORTANCE_LOW);
        ch.setDescription("The book that is playing, with Play and Pause");
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "SonaBookz:playing");
        wake.setReferenceCounted(false);
        WifiManager wm = (WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE);
        if (wm != null) {
            @SuppressWarnings("deprecation") int mode = WifiManager.WIFI_MODE_FULL_HIGH_PERF;
            wifi = wm.createWifiLock(mode, "SonaBookz:streaming");
            wifi.setReferenceCounted(false);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || intent.getBooleanExtra("stop", false)) {
            release();
            stopForeground(STOP_FOREGROUND_REMOVE);
            stopSelf();
            return START_NOT_STICKY;
        }
        boolean playing = intent.getBooleanExtra("playing", false);
        Notification n = build(playing, intent.getStringExtra("title"), intent.getStringExtra("detail"));
        if (playing) {
            if (Build.VERSION.SDK_INT >= 29) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            else startForeground(ID, n);
            wake.acquire(4 * 60 * 60 * 1000L);       // at most 4 hours at a time; renewed on every update
            if (wifi != null) wifi.acquire();
        } else {
            // Paused: the phone may sleep, but the notification stays so you can press Play.
            release();
            stopForeground(STOP_FOREGROUND_DETACH);
            ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).notify(ID, n);
        }
        return START_NOT_STICKY;
    }

    private Notification build(boolean playing, String title, String detail) {
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent show = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Intent t = new Intent(this, MainActivity.class).setAction(ACTION_TOGGLE).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent toggle = PendingIntent.getActivity(this, 1, t, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Action act = new Notification.Action.Builder(null, playing ? "Pause" : "Play", toggle).build();
        return new Notification.Builder(this, CHANNEL)
                .setSmallIcon(playing ? android.R.drawable.ic_media_play : android.R.drawable.ic_media_pause)
                .setContentTitle((playing ? "Playing: " : "Paused: ") + (title == null ? "Book Adventures With Sona" : title))
                .setContentText(detail == null ? "" : detail)
                .setContentIntent(show)
                .addAction(act)
                .setOngoing(playing)
                .setOnlyAlertOnce(true)
                .setCategory(Notification.CATEGORY_TRANSPORT)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .build();
    }

    private void release() {
        if (wake != null && wake.isHeld()) wake.release();
        if (wifi != null && wifi.isHeld()) wifi.release();
    }

    @Override
    public void onDestroy() {
        release();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
