package app.takabook.fresh;

/** Only these destinations are reachable from the launcher, widget and shortcuts. */
final class Routes {
    private Routes() {}
    static final String EXPENSE = "app.takabook.fresh.EXPENSE";
    static final String INCOME = "app.takabook.fresh.INCOME";
    static final String TRANSFER = "app.takabook.fresh.TRANSFER";

    static String forAction(String action) {
        if (EXPENSE.equals(action)) return "expense";
        if (INCOME.equals(action)) return "income";
        if (TRANSFER.equals(action)) return "transfer";
        return "";
    }
}
