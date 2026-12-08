package com.darasani.learning;

import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.net.Uri;
import android.os.Environment;
import android.provider.Settings;
import android.database.Cursor;
import android.widget.Toast;

import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;

@CapacitorPlugin(name = "ApkUpdater")
public class ApkUpdaterPlugin extends Plugin {
    private static final String APK_FILE_NAME = "Darasani-CBC-update.apk";

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String url = call.getString("url");
        if (url == null || !url.startsWith("https://github.com/Abucheridev/Darasani-cbc-learning/releases/")) {
            call.reject("The update download address is invalid.");
            return;
        }

        Context context = getContext();
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O
                && !context.getPackageManager().canRequestPackageInstalls()) {
            Intent settingsIntent = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + context.getPackageName())
            );
            settingsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(settingsIntent);
            call.reject("Allow Darasani CBC to install updates, then return to App Updates and tap Update now again.");
            return;
        }

        DownloadManager manager = (DownloadManager) context.getSystemService(Context.DOWNLOAD_SERVICE);
        if (manager == null) {
            call.reject("Android download service is unavailable on this device.");
            return;
        }

        File downloadDirectory = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
        if (downloadDirectory == null) {
            call.reject("Darasani could not access its update download folder.");
            return;
        }
        File previousApk = new File(downloadDirectory, APK_FILE_NAME);
        if (previousApk.exists() && !previousApk.delete()) {
            call.reject("Could not replace an earlier update file. Please try again.");
            return;
        }

        DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
        request.setTitle("Darasani CBC update");
        request.setDescription("Downloading the latest Darasani CBC version");
        request.setMimeType("application/vnd.android.package-archive");
        request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
        request.setAllowedOverMetered(true);
        request.setAllowedOverRoaming(false);
        request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, APK_FILE_NAME);

        final long downloadId;
        call.setKeepAlive(true);
        try {
            downloadId = manager.enqueue(request);
        } catch (Exception error) {
            call.reject("Android could not start the APK download.", error);
            return;
        }

        BroadcastReceiver receiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context receiverContext, Intent intent) {
                if (!DownloadManager.ACTION_DOWNLOAD_COMPLETE.equals(intent.getAction())
                        || intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1) != downloadId) {
                    return;
                }
                try {
                    receiverContext.unregisterReceiver(this);
                } catch (IllegalArgumentException ignored) {
                    // Receiver was already unregistered.
                }

                try (Cursor cursor = manager.query(new DownloadManager.Query().setFilterById(downloadId))) {
                    if (cursor == null || !cursor.moveToFirst()
                            || cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS))
                            != DownloadManager.STATUS_SUCCESSFUL) {
                        call.reject("Darasani update download failed. Please try again.");
                        Toast.makeText(receiverContext, "Darasani update download failed. Please try again.", Toast.LENGTH_LONG).show();
                        return;
                    }

                    File apk = new File(downloadDirectory, APK_FILE_NAME);
                    if (!apk.isFile() || apk.length() == 0) {
                        call.reject("The downloaded update file is missing. Please try again.");
                        Toast.makeText(receiverContext, "The downloaded update file is missing.", Toast.LENGTH_LONG).show();
                        return;
                    }

                    Uri apkUri = FileProvider.getUriForFile(
                            receiverContext,
                            receiverContext.getPackageName() + ".fileprovider",
                            apk
                    );
                    Intent installIntent = new Intent(Intent.ACTION_VIEW);
                    installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                    installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                    receiverContext.startActivity(installIntent);
                    JSObject result = new JSObject();
                    result.put("downloadId", downloadId);
                    call.resolve(result);
                } catch (Exception error) {
                    call.reject("Could not open Android installer. Please try again.", error);
                    Toast.makeText(receiverContext, "Could not open Android's installer. Please try again.", Toast.LENGTH_LONG).show();
                }
            }
        };

        IntentFilter filter = new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE);
        ContextCompat.registerReceiver(context, receiver, filter, ContextCompat.RECEIVER_EXPORTED);

    }
}
