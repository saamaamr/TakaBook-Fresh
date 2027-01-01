package app.takabook.fresh;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

/** The widget contains only action buttons. It never reads or shows ledger balances. */
public final class QuickWidget extends AppWidgetProvider {
    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        RemoteViews view = new RemoteViews(context.getPackageName(), R.layout.quick_widget);
        bind(context, view, R.id.home, Intent.ACTION_MAIN);
        bind(context, view, R.id.expense, Routes.EXPENSE);
        bind(context, view, R.id.income, Routes.INCOME);
        bind(context, view, R.id.transfer, Routes.TRANSFER);
        for (int id : ids) manager.updateAppWidget(id, view);
    }

    private static void bind(Context context, RemoteViews views, int id, String action) {
        Intent intent = new Intent(context, TakaBookActivity.class).setAction(action);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        PendingIntent pending = PendingIntent.getActivity(context, id, intent,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        views.setOnClickPendingIntent(id, pending);
    }
}
