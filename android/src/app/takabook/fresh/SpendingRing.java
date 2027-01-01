package app.takabook.fresh;

import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.view.Gravity;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import static app.takabook.fresh.TakaBookActivity.GREY;
import static app.takabook.fresh.TakaBookActivity.INK;

/** The compact home ring and full reports share one expense category palette. */
final class SpendingRing extends View {
    private static final int TOP_CATEGORIES=7;
    private static final int[] COLORS={
        0xff078673,0xffeda549,0xff8375da,0xff50a8cf,
        0xffde6578,0xff8bb642,0xff4271c7
    };
    private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF oval=new RectF();
    private final long[] amounts;
    private final int[] colors;
    private final long total;

    private SpendingRing(TakaBookActivity a,long[] amounts,long total){
        super(a);
        this.amounts=amounts;
        this.total=total;
        colors=new int[amounts.length];
        for(int i=0;i<amounts.length;i++)colors[i]=colorAt(i);
        paint.setStyle(Paint.Style.STROKE);
        setContentDescription("Spending across "+amounts.length+(amounts.length==1?" category":" categories"));
    }

    static int colorAt(int index){
        if(index<COLORS.length)return COLORS[index];
        // Continue around the hue wheel at the golden angle for longer category lists.
        float hue=(float)((18+(index-COLORS.length)*137.508)%360);
        return Color.HSVToColor(new float[]{hue,.65f,.74f});
    }

    // Used by the report dialog and the PDF. Bound the separator by the slice
    // width so even a small category stays visible beside a large one.
    static void drawPie(Canvas canvas,RectF oval,long[] amounts,long total){
        if(total<=0||amounts.length==0)return;
        Paint brush=new Paint(Paint.ANTI_ALIAS_FLAG);
        double start=-90;
        for(int i=0;i<amounts.length;i++){
            if(amounts[i]<=0)continue;
            double sweep=360d*amounts[i]/total;
            double gap=amounts[i]==total?0:Math.min(.95,sweep*.1);
            brush.setColor(colorAt(i));
            canvas.drawArc(oval,(float)(start+gap/2),(float)(sweep-gap),true,brush);
            start+=sweep;
        }
    }

    static void showReport(TakaBookActivity a,LinearLayout parent,Map<String,Long> cats,long total){
        if(total<=0||cats.isEmpty()){
            a.hint(parent,"No expenses for this period.");
            return;
        }
        List<String> names=new ArrayList<>(cats.keySet());
        names.sort((x,y)->{
            int byAmount=Long.compare(cats.get(y),cats.get(x));
            return byAmount!=0?byAmount:x.compareTo(y);
        });
        long[] values=new long[names.size()];
        for(int i=0;i<values.length;i++)values[i]=cats.get(names.get(i));
        View pie=new View(a){
            final RectF bounds=new RectF();
            @Override protected void onDraw(Canvas canvas){
                float radius=Math.min(getWidth(),getHeight())/2f;
                float cx=getWidth()/2f,cy=getHeight()/2f;
                bounds.set(cx-radius,cy-radius,cx+radius,cy+radius);
                drawPie(canvas,bounds,values,total);
            }
        };
        pie.setContentDescription("Expense pie chart, "+names.size()+(names.size()==1?" category":" categories"));
        parent.addView(pie,-1,a.px(158));
        a.gap(pie,9);
        for(int i=0;i<names.size();i++){
            LinearLayout row=a.row(parent);
            a.gap(row,i==0?12:3);
            View marker=new View(a);
            marker.setBackground(a.shape(colorAt(i),3,0));
            row.addView(marker,a.px(10),a.px(10));
            String name=names.get(i).isEmpty()?"Uncategorized":names.get(i);
            double pct=100d*values[i]/total;
            String share=pct>0&&pct<.1?"<0.1%":String.format(Locale.US,"%.1f%%",pct).replace(".0%","%");
            String value=a.currency.money(values[i]);
            TextView category=a.label(row,name,14,INK,false);
            a.grow(category);a.pad(category,7,4);
            TextView percentage=a.label(row,share,13,GREY,false);
            a.pad(percentage,5,4);
            TextView price=a.label(row,value,14,INK,true);
            price.setGravity(Gravity.END|Gravity.CENTER_VERTICAL);
            price.setMinWidth(a.px(78));
            // Let a long amount wrap beneath the name on small phones.
            if(price.getPaint().measureText(value)+percentage.getPaint().measureText(share)
                    +category.getTextSize()*5>a.px(a.getResources().getConfiguration().screenWidthDp-104)){
                row.removeView(price);
                parent.addView(price,-1,-2);
            }
        }
    }

    @Override protected void onDraw(Canvas canvas){
        float side=Math.min(getWidth(),getHeight());
        float inset=side*10/128;
        oval.set(inset,inset,side-inset,side-inset);
        paint.setStrokeWidth(side*13/128);
        if(total<=0)return;
        float start=-90;
        for(int i=0;i<amounts.length;i++){
            float degrees=(float)(360d*amounts[i]/total);
            float gap=amounts.length==1?0:Math.min(2.25f,degrees/4);
            paint.setColor(colors[i]);
            canvas.drawArc(oval,start+gap/2,degrees-gap,false,paint);
            start+=degrees;
        }
    }

    static void show(TakaBookActivity a,LinearLayout page,Map<String,Long> cats,long total){
        List<String> names=a.rank(cats);
        // The legend is compact, but every category contributes its own arc.
        long[] amounts=new long[names.size()];
        for(int i=0;i<names.size();i++)amounts[i]=cats.get(names.get(i));
        LinearLayout card=a.card(page);
        card.setPadding(a.px(15),a.px(2),a.px(15),a.px(12));
        LinearLayout header=a.row(card);
        a.grow(a.label(header,"Spending by category",16,INK,true));
        TextView report=a.link(header,"Report →","report");
        report.setContentDescription("Full report");
        report.setTextSize(13);
        report.setMinHeight(a.px(48));
        a.pad(report,4,4);

        // Preserve the exact amounts at large font sizes, even if that means
        // moving the legend below the chart or the total outside the circle.
        int available=a.px(a.getResources().getConfiguration().screenWidthDp-62);
        int maxSize=Math.min(a.px(122),Math.round(available*.38f));
        int preferred=a.px(names.size()<=2?92:names.size()==3?104:names.size()==4?115:122);
        LinearLayout summary=a.col(null);
        TextView title=a.label(summary,"Spent",12,GREY,false);
        TextView amount=a.label(summary,a.currency.money(total),15,INK,true);
        a.pad(title,0,1);
        a.pad(amount,0,1);
        // Let a short legend reduce the card height. Expand the ring only if
        // the extra space actually lets the exact total fit inside it.
        int needed=(int)Math.ceil(Math.max(amount.getPaint().measureText(a.currency.money(total))/.66f,
            (amount.getTextSize()+title.getTextSize())/.36f));
        boolean inside=needed<=maxSize;
        int size=Math.min(maxSize,inside?Math.max(preferred,needed):preferred);
        boolean stacked=available-size-a.px(26)<report.getTextSize()*5+report.getPaint().measureText(a.currency.money(total));
        LinearLayout chart=stacked?a.col(card):a.row(card);
        if(stacked)chart.setGravity(Gravity.CENTER_HORIZONTAL);
        FrameLayout plot=new FrameLayout(a);
        chart.addView(plot,size,size);
        plot.addView(new SpendingRing(a,amounts,total),-1,-1);
        LinearLayout legend=a.col(chart);
        if(!stacked){
            a.grow(legend);
            legend.setPadding(a.px(12),0,0,0);
        }
        if(inside){
            title.setGravity(Gravity.CENTER);
            amount.setGravity(Gravity.CENTER);
            plot.addView(summary,new FrameLayout.LayoutParams(-2,-2,Gravity.CENTER));
        }else legend.addView(summary,-1,-2);
        if(names.size()>TOP_CATEGORIES){
            TextView scope=a.label(legend,"Top "+TOP_CATEGORIES+" of "+names.size()+" categories",11,GREY,false);
            a.pad(scope,0,1);
        }
        for(int i=0;i<Math.min(names.size(),TOP_CATEGORIES);i++){
            String name=names.get(i).isEmpty()?"Uncategorized":names.get(i);
            LinearLayout row=a.row(legend);
            row.setMinimumHeight(a.px(amounts.length>4?23:29));
            View marker=new View(a);
            marker.setBackground(a.shape(COLORS[i],3,0));
            row.addView(marker,a.px(9),a.px(9));
            String value=a.currency.money(amounts[i]);
            boolean vertical=stacked&&available-a.px(23)<report.getTextSize()*5+report.getPaint().measureText(value);
            LinearLayout pair=vertical?a.col(row):a.row(row);
            a.grow(pair);
            TextView label=a.label(pair,name,13,INK,false);
            a.pad(label,6,2);
            if(!vertical)a.grow(label);
            TextView price=a.label(pair,value,13,INK,true);
            a.pad(price,vertical?6:0,2);
            row.setContentDescription(name+", "+value);
            row.setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_YES);
            pair.setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        }
    }
}
