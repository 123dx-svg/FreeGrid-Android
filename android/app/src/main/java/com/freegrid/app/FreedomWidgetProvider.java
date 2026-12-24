package com.freegrid.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.widget.RemoteViews;

/**
 * 桌面小部件「自由时间」—— 只渲染 App 通过 FreedomWidgetPlugin 写入 SharedPreferences 的快照。
 * 所有数值/格式化都在 Web 侧算好,这里保持“笨”渲染。星空/流星是静态背景图(小部件不能做动画)。
 */
public class FreedomWidgetProvider extends AppWidgetProvider {
    public static final String PREFS = "freegrid_widget";

    private static final int FLAGS = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;

    private static PendingIntent openApp(Context ctx, int reqCode, String deepLink) {
        Intent intent;
        if (deepLink != null) {
            intent = new Intent(Intent.ACTION_VIEW, Uri.parse(deepLink));
            intent.setClass(ctx, MainActivity.class);
        } else {
            intent = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
            if (intent == null) {
                intent = new Intent(ctx, MainActivity.class);
            }
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(ctx, reqCode, intent, FLAGS);
    }

    static void render(Context ctx, AppWidgetManager mgr, int id) {
        SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.freedom_widget);

        boolean hidden = PrivacyGate.enabled(ctx);
        v.setTextViewText(R.id.widget_kicker, hidden ? "自由日记" : p.getString("kicker", "FREEDOM"));
        v.setTextViewText(R.id.widget_number, hidden ? "•••" : p.getString("number", "—"));
        v.setTextViewText(R.id.widget_unit, hidden ? "" : p.getString("unit", ""));
        v.setTextViewText(R.id.widget_sub, hidden ? "解锁后查看" : p.getString("sub", "打开 App 记一笔"));

        // 按财务状态给主数字上色:求生=ember 红 / 临界=amber 琥珀 / 财富自由=moss 绿 / 其余=默认白
        String state = hidden ? "normal" : p.getString("state", "normal");
        int accent;
        switch (state) {
            case "survival": accent = 0xFFF06E5A; break;
            case "warning":  accent = 0xFFF0B95F; break;
            case "inf":      accent = 0xFF8CD19E; break;
            default:         accent = 0xFFF0F1F5; break;
        }
        v.setTextColor(R.id.widget_number, accent);


        // 点中部 = 打开 App;两个按钮 = 复用桌面快捷方式的深链直达记账
        v.setOnClickPendingIntent(R.id.widget_center, openApp(ctx, 0, null));
        v.setOnClickPendingIntent(R.id.widget_btn_expense, openApp(ctx, 1, "freegrid://record/expense"));
        v.setOnClickPendingIntent(R.id.widget_btn_income, openApp(ctx, 2, "freegrid://record/income"));

        mgr.updateAppWidget(id, v);
    }

    /** 供插件在数据更新后刷新所有已放置的小部件。 */
    static void renderAll(Context ctx) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, FreedomWidgetProvider.class));
        for (int id : ids) {
            render(ctx, mgr, id);
        }
    }

    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        for (int id : ids) {
            render(ctx, mgr, id);
        }
    }
}
