package app.takabook.fresh;

import android.view.Gravity;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.time.YearMonth;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.function.Consumer;
import static app.takabook.fresh.TakaBookActivity.*;

final class MonthPicker {
    static void show(TakaBookActivity a,String month,Consumer<String> choose){
        YearMonth selected=YearMonth.parse(month);
        Locale locale=a.getResources().getConfiguration().getLocales().get(0);
        DateTimeFormatter shortName=DateTimeFormatter.ofPattern("LLL",locale);
        DateTimeFormatter fullName=DateTimeFormatter.ofPattern("LLLL yyyy",locale);
        LinearLayout panel=a.panel("Choose month"),header=a.row(panel);
        TextView prev=arrow(a,header,"‹","Previous year");
        TextView title=a.label(header,"",18,INK,true);
        a.grow(title);title.setGravity(Gravity.CENTER);
        title.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        TextView next=arrow(a,header,"›","Next year");
        LinearLayout grid=a.col(panel);
        Consumer<String> select=value->{a.close();choose.accept(value);};

        class YearGrid {
            int year=selected.getYear();
            void draw(){
                title.setText(Integer.toString(year));
                prev.setEnabled(year>1900);next.setEnabled(year<2100);
                prev.setAlpha(prev.isEnabled()?1f:.35f);next.setAlpha(next.isEnabled()?1f:.35f);
                grid.removeAllViews();
                for(int start=1;start<=12;start+=3){
                    LinearLayout row=a.row(grid);
                    for(int i=start;i<start+3;i++){
                        YearMonth value=YearMonth.of(year,i);
                        boolean active=value.equals(selected);
                        TextView cell=a.compactAction(row,value.format(shortName),"",active?TEAL:BG,active?WHITE:INK);
                        cell.setSelected(active);
                        cell.setContentDescription(value.format(fullName));
                        cell.setOnClickListener(v->select.accept(value.toString()));
                    }
                }
            }
        }
        YearGrid months=new YearGrid();
        prev.setOnClickListener(v->{months.year--;months.draw();});
        next.setOnClickListener(v->{months.year++;months.draw();});
        months.draw();
        TextView now=a.soft(panel,"This month","");
        now.setMinHeight(a.px(48));
        now.setOnClickListener(v->select.accept(Ledger.today().substring(0,7)));
    }

    private static TextView arrow(TakaBookActivity a,LinearLayout row,String text,String description){
        TextView button=a.link(row,text,"");
        button.setContentDescription(description);
        button.setMinWidth(a.px(48));button.setMinHeight(a.px(48));
        button.setTextSize(24);a.pad(button,0,2);
        return button;
    }
}
