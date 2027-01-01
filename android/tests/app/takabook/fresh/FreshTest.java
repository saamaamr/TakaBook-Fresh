package app.takabook.fresh;

import org.junit.Test;
import static org.junit.Assert.*;

public class FreshTest {
    @Test public void shortcutsAreScopedToFresh() {
        assertEquals("expense", Routes.forAction("app.takabook.fresh.EXPENSE"));
        assertEquals("income", Routes.forAction("app.takabook.fresh.INCOME"));
        assertEquals("transfer", Routes.forAction("app.takabook.fresh.TRANSFER"));
        assertEquals("", Routes.forAction("unrecognized"));
    }

    @Test public void calculatorRoundsOnlyTheFinalResult() {
        Ledger.Unit dollar = new Ledger.Unit("USD", "US Dollar", 2);
        assertEquals(1250L, dollar.calc("10+25%"));
        assertEquals(100L, dollar.calc("1/3*3"));
        assertEquals(1700L, dollar.calc("2+3*5"));
        assertEquals(2500L, dollar.calc("(2+3)*5"));
        assertEquals("USD 12.50", dollar.money(1250));
        assertThrows(IllegalArgumentException.class, () -> dollar.calc("1.234"));
    }

    @Test public void currenciesKeepTheirOwnPrecision() {
        Ledger.Unit yen = new Ledger.Unit("JPY", "Japanese Yen", 0);
        Ledger.Unit dinar = new Ledger.Unit("KWD", "Kuwaiti Dinar", 3);
        assertEquals(13L, yen.calc("25/2"));
        assertEquals("JPY 13", yen.money(13));
        assertEquals(125L, dinar.calc("1/8"));
        assertEquals("KWD 0.125", dinar.money(125));
        assertEquals("৳12.50", Ledger.money(1250));
    }
}
