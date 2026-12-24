package com.freegrid.app;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Build;
import android.os.CancellationSignal;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.TextView;

// The lock is per installation, outside the ledger and its backup/restore path.
// Only the platform authentication callback can uncover a protected WebView.
final class PrivacyGate {
    interface Completion { void finish(boolean enabled, String error); }
    private static final int CONFIRM_DEVICE = 0x46A1;
    private static final String SET_SCREEN_LOCK = "请先在系统设置中设置锁屏密码，再回来验证。";
    private final Activity activity;
    private final View ledger;
    private final View cover;
    private final TextView message;
    private final View retry;
    private boolean locked;
    private boolean resumed;
    private boolean promptOnResume;
    private boolean busy;
    private CancellationSignal signal;
    private Completion change;
    private Runnable start;

    static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences("freegrid_privacy", Context.MODE_PRIVATE);
    }

    static boolean enabled(Context ctx) {
        return prefs(ctx).getBoolean("locked", false);
    }

    PrivacyGate(Activity activity, View ledger) {
        this.activity = activity;
        this.ledger = ledger;
        cover = activity.getLayoutInflater().inflate(R.layout.privacy_gate, null);
        message = cover.findViewById(R.id.privacy_message);
        retry = cover.findViewById(R.id.privacy_retry);
        retry.setOnClickListener(v -> authenticate());
        cover.setVisibility(View.GONE);
        activity.addContentView(cover, new ViewGroup.LayoutParams(-1, -1));
        if (enabled(activity)) {
            activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
            hideLedger();
        }
    }

    void whenUnlocked(Runnable ready) {
        if (locked) start = ready;
        else ready.run();
    }

    void setEnabled(boolean requested, Completion done) {
        if (!resumed || busy || locked || requested == enabled(activity)) {
            done.finish(enabled(activity), "请返回应用后重试");
            return;
        }
        change = done;
        authenticate();
    }

    private void hideLedger() {
        locked = true;
        promptOnResume = true;
        ledger.setVisibility(View.INVISIBLE);
        ledger.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        cover.setVisibility(View.VISIBLE);
    }

    void pause() {
        resumed = false;
        if (enabled(activity) && !locked) hideLedger();
    }

    void resume() {
        resumed = true;
        if (locked && promptOnResume && !busy) authenticate();
    }

    void destroy() {
        busy = false;
        if (signal != null) signal.cancel();
        start = null;
        change = null;
    }

    @SuppressWarnings("deprecation")
    private void authenticate() {
        if (busy || !resumed) return;
        busy = true;
        promptOnResume = false;
        retry.setEnabled(false);
        String title = change == null ? "解锁自由日记" : enabled(activity) ? "关闭应用锁" : "开启应用锁";
        KeyguardManager keyguard = activity.getSystemService(KeyguardManager.class);
        if (keyguard == null || !keyguard.isDeviceSecure()) {
            finish(SET_SCREEN_LOCK);
            return;
        }
        try {
            if (Build.VERSION.SDK_INT >= 30) {
                signal = new CancellationSignal();
                new BiometricPrompt.Builder(activity)
                    .setTitle(title)
                    .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG |
                        BiometricManager.Authenticators.DEVICE_CREDENTIAL)
                    .build().authenticate(signal, activity.getMainExecutor(),
                        new BiometricPrompt.AuthenticationCallback() {
                            @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                                finish(null);
                            }
                            @Override public void onAuthenticationError(int code, CharSequence error) {
                                finish(error.toString());
                            }
                        });
            } else {
                Intent confirm = keyguard.createConfirmDeviceCredentialIntent(title, "请验证手机锁屏密码");
                if (confirm == null) finish(SET_SCREEN_LOCK);
                else activity.startActivityForResult(confirm, CONFIRM_DEVICE);
            }
        } catch (RuntimeException unavailable) {
            finish("系统验证暂不可用，请重试");
        }
    }

    boolean handleResult(int request, int result) {
        if (request != CONFIRM_DEVICE || !busy || Build.VERSION.SDK_INT >= 30) return false;
        finish(result == Activity.RESULT_OK ? null : "验证已取消");
        return true;
    }

    private void finish(String error) {
        if (!busy || activity.isDestroyed() || activity.isFinishing()) return;
        busy = false;
        signal = null;
        retry.setEnabled(true);
        promptOnResume = false;
        Completion done = change;
        change = null;
        if (error == null && done != null) {
            boolean before = enabled(activity);
            if (!prefs(activity).edit().putBoolean("locked", !before).commit()) {
                prefs(activity).edit().putBoolean("locked", before).apply();
                error = "无法保存应用锁设置，请重试";
            } else {
                if (before) activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
                else activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
                FreedomWidgetProvider.renderAll(activity);
            }
        }
        // A result may arrive after the user has already left the app. On older
        // Android the credential Activity returns its result just before onResume.
        if (error == null && !resumed && Build.VERSION.SDK_INT >= 30 && enabled(activity)) {
            hideLedger();
        } else if (error == null) {
            locked = false;
            message.setText("验证身份后查看账本");
            cover.setVisibility(View.GONE);
            ledger.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
            ledger.setVisibility(View.VISIBLE);
            if (start != null) {
                Runnable ready = start;
                start = null;
                ready.run();
            }
        } else {
            message.setText(error);
        }
        if (done != null) done.finish(enabled(activity), error);
    }
}
