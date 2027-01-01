package app.takabook.fresh;

import android.content.res.ColorStateList;
import android.graphics.*;
import android.graphics.drawable.*;
import android.view.*;
import android.widget.*;
import java.util.Locale;
import java.util.Map;
import static app.takabook.fresh.Ledger.*;
import static app.takabook.fresh.TakaBookActivity.*;

/** Native dashboard controls for TakaBook Fresh. */
final class HomeDesign {
    private final TakaBookActivity a;
    HomeDesign(TakaBookActivity activity){a=activity;}

    Drawable icon(int resource,int size,int color){
        Drawable image=a.getDrawable(resource).mutate();
        image.setBounds(0,0,a.px(size),a.px(size));
        image.setTint(color);
        return image;
    }
    private void glyph(LinearLayout row,int resource,int size,int tint,int background){
        ImageView image=new ImageView(a);
        image.setImageResource(resource);
        image.setColorFilter(tint);
        image.setBackground(a.shape(background,size==28?14:11,0));
        a.pad(image,size==28?5:7,size==28?5:7);
        image.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        row.addView(image,a.px(size),a.px(size));
    }
    private int room(){
        return (int)(a.getResources().getConfiguration().screenWidthDp/a.getResources().getConfiguration().fontScale);
    }
    void syncStatus(TextView badge,String status){
        if(badge==null)return;
        badge.setText(status);
        badge.setCompoundDrawables(icon("Synced".equals(status)?R.drawable.tb_synced:R.drawable.tb_sync,16,TEAL),null,null,null);
        badge.setCompoundDrawablePadding(a.px(4));
    }
    void navigation(LinearLayout root,String tab){
        View rule=new View(a);rule.setBackgroundColor(BORDER);root.addView(rule,-1,1);
        LinearLayout nav=a.row(root);nav.setBackgroundColor(WHITE);a.pad(nav,4,5);
        String[] names={"Home","History","+","Budget","More"};
        int[] icons={R.drawable.tb_home,R.drawable.tb_history,0,R.drawable.tb_budget,R.drawable.tb_more};
        for(int i=0;i<names.length;i++){
            String n=names[i];
            if(i==2){
                LinearLayout slot=a.row(nav);a.grow(slot);slot.setGravity(Gravity.CENTER);
                TextView plus=a.button(slot,"+","new");
                plus.setTextSize(28);plus.setContentDescription("New transaction");
                a.pad(plus,0,0);plus.setWidth(a.px(48));plus.setMinHeight(a.px(48));
                plus.setBackground(new RippleDrawable(ColorStateList.valueOf(0x30ffffff),a.shape(TEAL,16,0),null));
                continue;
            }
            boolean active=tab.equals(n);
            int color=active?TEAL:GREY;
            TextView item=a.btn(nav,n,n,WHITE,color);
            item.setSelected(active);item.setTextSize(12);
            item.setCompoundDrawables(null,icon(icons[i],22,color),null,null);
            item.setCompoundDrawablePadding(a.px(3));
            a.pad(item,1,4);item.setMinHeight(a.px(50));a.grow(item);
        }
    }

    /** Scale the decorative lines with the card and keep the amount unobstructed. */
    private static final class FlowBackground extends GradientDrawable {
        private final Paint line=new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Path wave=new Path();
        FlowBackground(boolean negative,int radius){
            super(Orientation.TL_BR,negative?new int[]{0xff902038,0xffb32e40}:new int[]{DEEP,TEAL});
            setCornerRadius(radius);
            line.setStyle(Paint.Style.STROKE);line.setStrokeWidth(.85f);
            line.setColor(negative?0x36ffded3:0x3492efd0);
            for(int i=0;i<16;i++){
                wave.moveTo(132+4*i,132);
                wave.cubicTo(184,64-i*3,305,114+i*2,372,14+i*4);
            }
        }
        @Override public void draw(Canvas canvas){
            super.draw(canvas);
            Rect b=getBounds();
            canvas.save();canvas.translate(b.left,b.top);canvas.scale(b.width()/360f,b.height()/188f);
            canvas.clipRect(0,0,360,188);canvas.drawPath(wave,line);canvas.restore();
        }
    }
    private TextView arrow(LinearLayout row,boolean back){
        TextView b=a.link(row,back?"‹":"›",back?"prev":"next");
        b.setContentDescription(back?"Previous month":"Next month");
        a.pad(b,0,0);b.setMinWidth(a.px(42));b.setMinHeight(a.px(44));
        b.setTextColor(WHITE);b.setTextSize(22);
        return b;
    }
    void cashFlow(LinearLayout page,String month,long[] values){
        long net=values[0]-values[1];
        int caption=net<0?0xfffff0f1:MINT;
        LinearLayout hero=a.card(page);
        hero.setBackground(new FlowBackground(net<0,a.px(19)));
        hero.setPadding(a.px(16),0,a.px(8),a.px(8));
        a.gap(hero,4);
        boolean narrow=room()<310;
        LinearLayout top=a.row(hero);
        TextView title=a.label(top,"Net cash flow",13,caption,true);a.grow(title);
        if(narrow)top=a.row(hero);
        arrow(top,true);
        String date=format(calendar(month+"-01").getTime(),room()<365?"MMM yyyy":"MMMM yyyy");
        TextView pick=a.link(top,date,"chooseMonth");a.pad(pick,1,0);
        pick.setTextSize(13);pick.setTextColor(WHITE);pick.setMinHeight(a.px(44));
        pick.setCompoundDrawablePadding(a.px(5));
        if(narrow)a.grow(pick);
        else pick.setCompoundDrawables(icon(R.drawable.tb_calendar,16,WHITE),null,
                room()>=385?icon(R.drawable.tb_chevron,13,WHITE):null,null);
        pick.setContentDescription("Choose month, "+date);
        arrow(top,false);
        TextView amount=a.label(hero,a.currency.money(net),27,WHITE,true);
        amount.setTypeface(Typeface.DEFAULT_BOLD);amount.setLetterSpacing(-.025f);
        a.pad(amount,0,0);
        View rule=new View(a);rule.setBackgroundColor(0x40ffffff);
        hero.addView(rule,-1,1);a.gap(rule,4);
        LinearLayout amounts=a.row(hero);a.gap(amounts,6);
        for(int i=0;i<2;i++){
            boolean in=i==0;
            if(!in){
                View divider=new View(a);divider.setBackgroundColor(0x40ffffff);amounts.addView(divider,1,a.px(32));
            }
            LinearLayout block=a.row(amounts);a.grow(block);
            if(!in)block.setPadding(a.px(10),0,0,0);
            if(!narrow)glyph(block,in?R.drawable.tb_down_left:R.drawable.tb_up_right,28,
                in?0xffb5ffcf:0xffffdaab,in?0x24c8ffe5:0x24ffe6bd);
            LinearLayout text=a.col(block);a.grow(text);
            text.setPadding(narrow?0:a.px(7),0,a.px(2),0);
            a.pad(a.label(text,in?"Income":"Expenses",12,caption,false),0,0);
            a.pad(a.label(text,a.currency.money(values[i]),16,WHITE,true),0,0);
        }
        LinearLayout quick=a.row(page);a.gap(quick,5);
        shortcut(quick,"Expense",R.drawable.tb_minus,true);
        shortcut(quick,"Income",R.drawable.tb_plus,false);
        shortcut(quick,"Transfer",R.drawable.tb_transfer,false);
    }
    private void shortcut(LinearLayout row,String name,int image,boolean primary){
        TextView b=a.compactAction(row,name,name.toLowerCase(Locale.ROOT),primary?TEAL:WHITE,primary?WHITE:INK);
        Drawable body=a.shape(primary?TEAL:WHITE,12,primary?0:BORDER);
        Drawable touch=new RippleDrawable(ColorStateList.valueOf(0x21008775),body,null);
        b.setBackground(new InsetDrawable(touch,a.px(3),a.px(5),a.px(3),a.px(5)));
        int size=room()<350?14:17;
        int gap=room()<350?3:6;
        b.setCompoundDrawables(icon(image,size,primary?WHITE:TEAL),null,null,null);
        b.setCompoundDrawablePadding(a.px(gap));
        b.setTextSize(room()<350?12:13);
        int width=(a.getResources().getConfiguration().screenWidthDp-32)/3;
        int text=Math.round(b.getPaint().measureText(name)/a.getResources().getDisplayMetrics().density);
        int pad=Math.max(5,(width-text-size-gap)/2-1);
        a.pad(b,pad,7);
    }
    private void accountIcon(LinearLayout cell,String name){
        String n=name.toLowerCase(Locale.ROOT);
        if(n.contains("loan")||n.contains("debt"))glyph(cell,R.drawable.tb_loan,34,ROSE,BLUSH);
        else if(n.contains("sav"))glyph(cell,R.drawable.tb_savings,34,0xff9b6014,0xfffff1da);
        else if(n.contains("bkash")||n.contains("nagad")||n.contains("rocket")||n.contains("mobile"))
            glyph(cell,R.drawable.tb_phone,34,0xffaf346d,0xfffce7f1);
        else if(n.contains("bank")||n.contains("card"))glyph(cell,R.drawable.tb_bank,34,0xff345fae,0xffeaf2ff);
        else glyph(cell,R.drawable.tb_wallet,34,TEAL,MINT);
    }
    void accounts(LinearLayout page,Map<String,Long> balances,int count,boolean masked){
        LinearLayout card=a.card(page);a.gap(card,5);a.pad(card,15,9);
        LinearLayout head=a.row(card);
        LinearLayout total=a.col(head);a.grow(total);
        int shown=balances.size();
        String info=shown==count?shown+(shown==1?" account":" accounts"):shown+" of "+count+" shown";
        String heading=room()<350?"Total balance":"Total balance · "+info;
        TextView totalTitle=a.label(total,heading,13,GREY,false);
        totalTitle.setContentDescription("Total balance, "+info);a.pad(totalTitle,0,0);
        long value=totalBalance(balances);
        TextView amount=a.label(total,a.accountAmount(value),18,!masked&&value<0?ROSE:INK,true);
        amount.setTypeface(Typeface.DEFAULT_BOLD);a.pad(amount,0,1);
        a.balanceEye(head);
        TextView manage=a.link(head,"Manage","manageHome");
        manage.setContentDescription("Manage accounts");manage.setTextSize(13);a.pad(manage,3,4);
        manage.setMinHeight(a.px(48));manage.setCompoundDrawablePadding(a.px(5));
        manage.setCompoundDrawables(icon(R.drawable.tb_manage,16,TEAL),null,null,null);
        if(shown==0){a.hint(card,"All accounts hidden");return;}
        View rule=new View(a);rule.setBackgroundColor(BORDER);card.addView(rule,-1,1);a.gap(rule,8);
        int columns=Math.min(shown,Math.max(1,Math.min(4,(room()-62)/126)));
        int index=0;
        LinearLayout line=null;
        for(Map.Entry<String,Long> item:balances.entrySet()){
            if(index%columns==0){line=a.row(card);a.gap(line,4);}
            String name=item.getKey();long balance=item.getValue();
            LinearLayout cell=a.row(line);a.grow(cell);cell.setMinimumHeight(a.px(48));
            cell.setPadding(index%columns==0?0:a.px(6),a.px(3),a.px(3),a.px(3));
            cell.setBackground(new RippleDrawable(ColorStateList.valueOf(0x28008775),null,a.shape(WHITE,10,0)));
            accountIcon(cell,name);
            LinearLayout content=a.col(cell);a.grow(content);content.setPadding(a.px(9),0,0,0);
            a.pad(a.label(content,name,12,GREY,false),0,1);
            a.pad(a.label(content,a.accountAmount(balance),15,masked?GREY:balance<0?ROSE:INK,true),0,1);
            cell.setContentDescription(name+", "+(masked?"balance hidden":a.currency.money(balance))+". View transactions");
            cell.setTag(name);a.action(cell,"accountHistory");index++;
        }
        while(index%columns!=0){View spacer=new View(a);line.addView(spacer,0,0);a.grow(spacer);index++;}
    }
}
