package app.takabook.fresh;

import org.json.*;
import java.math.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.function.BiConsumer;
import java.util.function.Supplier;
import java.text.*;
import java.io.*;
import java.util.zip.*;
import javax.crypto.*;
import javax.crypto.spec.*;

final class Ledger {
    static JSONObject obj(Object... args) {
        JSONObject o=new JSONObject();
        for(int i=0;i<args.length;i+=2) set(o,(String)args[i],args[i+1]);
        return o;
    }
    static void set(JSONObject o,String k,Object v) {
        try {o.put(k,v);}catch(Exception e){throw new IllegalArgumentException(e);}
    }
    static JSONObject parse(String s) {
        try{return new JSONObject(s);}catch(Exception e){throw new IllegalArgumentException(e);}
    }
    static JSONObject copy(JSONObject b){return parse(b.toString());}
    static JSONArray list(JSONObject b,String name){return b.optJSONArray(name);}
    static ArrayList<JSONObject> items(JSONObject b,String name){
        ArrayList<JSONObject> a=new ArrayList<>();
        JSONArray ar=list(b,name);
        if(ar!=null)for(int i=0;i<ar.length();i++)a.add(ar.optJSONObject(i));
        return a;
    }
    static String s(JSONObject o,String k){return o==null?"":o.optString(k,"");}
    static String uid(){return UUID.randomUUID().toString();}
    static long amount(JSONObject x){return x.optLong("cents");}
    static JSONObject blank(){
        JSONArray a=new JSONArray();
        for(String n:new String[]{"Cash","Bank","Bkash"})a.put(obj("name",n,"opening",0));
        return obj("version",1,"rows",new JSONArray(),"accounts",a,"primary","Cash","profile","Fresh",
                "deleted",new JSONArray(),"pinned",new JSONArray(),"budgets",new JSONArray(),"plans",new JSONArray());
    }
    // The wire fields retain their historical names, but are always integer
    // minor units of the ledger currency. A v1 book is always BDT.
    static final class Unit {
        final String code,name,symbol,placeholder;
        final int digits,scale;
        Unit(String code,String name,int digits){
            this.code=code;this.name=name;this.digits=digits;
            symbol=code.equals("BDT")?"৳":code;
            scale=BigInteger.TEN.pow(digits).intValue();
            placeholder=BigDecimal.ZERO.setScale(digits).toPlainString();
        }
        String text(long amount){return BigDecimal.valueOf(amount,digits).stripTrailingZeros().toPlainString();}
        String money(long amount){
            String prefix=code.equals("BDT")?symbol:code+" ";
            String format=amount%scale==0?"%,.0f":"%,."+digits+"f";
            return (amount<0?"−":"")+prefix+String.format(Locale.US,format,BigDecimal.valueOf(amount,digits).abs());
        }
        long calc(String str){return new AmountExpression(str,this).cents();}
    }
    private static final Unit BDT=new Unit("BDT","Bangladeshi Taka",2);
    private static volatile Map<String,Unit> currencies=Collections.singletonMap("BDT",BDT);
    static synchronized void loadCurrencies(Supplier<InputStream> source){
        if(currencies.size()>1)return;
        JSONObject raw=packagedDefaults(source);
        Map<String,Unit> options=new TreeMap<>();
        options.put("BDT",BDT);
        for(Iterator<String> it=raw.keys();it.hasNext();){
            String code=it.next();
            JSONObject data=raw.optJSONObject(code);
            if(data==null||!code.matches("[A-Z]{3}")||code.equals("BDT"))continue;
            int digits=data.optInt("digits",-1);
            if(digits>=0&&digits<=3)options.put(code,new Unit(code,s(data,"name"),digits));
        }
        currencies=Collections.unmodifiableMap(options);
    }
    static Collection<Unit> currencyChoices(){return currencies.values();}
    static boolean validCurrency(JSONObject book){
        if(book==null)return false;
        if(book.optInt("version")==1)return !book.has("currency");
        String code=s(book,"currency");
        return book.optInt("version")==2&&!code.equals("BDT")&&currencies.containsKey(code);
    }
    static Unit unit(JSONObject book){
        if(book==null||!book.has("currency")&&book.optInt("version",1)==1)return BDT;
        if(!validCurrency(book))throw new IllegalArgumentException("Unsupported ledger currency.");
        return currencies.get(s(book,"currency"));
    }
    static String text(long cents){return BDT.text(cents);}
    static String money(long cents){return BDT.money(cents);}
    static long calc(String str){return BDT.calc(str);}

    // Same bounded, exact arithmetic as web/ledger.js. Never round a subtotal.
    private static final class AmountExpression {
        static final BigInteger HUNDRED=BigInteger.valueOf(100);
        static final java.util.regex.Pattern TOKENS=java.util.regex.Pattern.compile("[0-9.]+|\\S");
        static final java.util.regex.Pattern NUMBER=java.util.regex.Pattern.compile("(?:[0-9]+(?:\\.[0-9]{0,3})?|\\.[0-9]{1,3})");
        static void require(boolean ok){if(!ok)throw new IllegalArgumentException("Invalid amount");}
        static final class Value {
            final BigInteger n,d;
            final boolean percent;
            Value(BigInteger n,BigInteger d){this(n,d,false);}
            Value(BigInteger num,BigInteger den,boolean rate){
                if(den.signum()==0)throw new ArithmeticException("Division by zero");
                BigInteger gcd=num.gcd(den);
                if(den.signum()<0)gcd=gcd.negate();
                n=num.divide(gcd);d=den.divide(gcd);percent=rate;
                require(n.abs().bitLength()<=4096&&d.bitLength()<=4096);
            }
        }
        final List<String> tokens=new ArrayList<>();
        final Unit unit;
        int pos;
        AmountExpression(String input,Unit unit){
            this.unit=unit;
            String raw=input.trim();
            require(raw.length()<=100);
            StringBuilder buf=new StringBuilder();
            for(char c:raw.replace('×','*').replace('x','*').replace('÷','/').replace('−','-').toCharArray())
                buf.append(c>='০'&&c<='৯'?(char)('0'+c-'০'):c);
            java.util.regex.Matcher m=TOKENS.matcher(buf);
            while(m.find())tokens.add(m.group());
        }
        String peek(){return pos<tokens.size()?tokens.get(pos):"";}
        boolean take(String key){
            if(!peek().equals(key))return false;
            pos++;return true;
        }
        Value primary(){
            Value a;
            if(take("(")){
                a=sum();
                require(take(")"));
            }else{
                String t=peek();
                require(NUMBER.matcher(t).matches());
                pos++;
                BigDecimal literal=new BigDecimal(t);
                // Allow fractional rates even in currencies without minor units.
                require(literal.scale()<=Math.max(2,unit.digits));
                a=new Value(literal.unscaledValue(),BigInteger.TEN.pow(literal.scale()));
            }
            return take("%")?new Value(a.n,a.d.multiply(HUNDRED),true):a;
        }
        Value power(boolean allowSign){
            boolean negative=allowSign&&take("-");
            Value a=primary();
            if(take("^")){
                Value k=power(true);
                require(k.d.equals(BigInteger.ONE)&&k.n.abs().compareTo(HUNDRED)<=0);
                require(a.n.signum()!=0||k.n.signum()>0);
                int e=k.n.abs().intValue();
                require((Math.max(a.n.abs().bitLength(),a.d.bitLength())-1)*e<=4096);
                BigInteger n=a.n.pow(e),d=a.d.pow(e);
                a=k.n.signum()<0?new Value(d,n):new Value(n,d);
            }
            return negative?new Value(a.n.negate(),a.d,a.percent):a;
        }
        Value product(boolean allowSign){
            Value a=power(allowSign);
            while(pos<tokens.size()){
                String prev=tokens.get(pos-1);
                boolean implicit=peek().equals("(")||((prev.equals(")")||prev.equals("%"))&&NUMBER.matcher(peek()).matches());
                boolean divide=take("/");
                if(!divide&&!take("*")&&!implicit)break;
                Value b=power(false);
                a=new Value(a.n.multiply(divide?b.d:b.n),a.d.multiply(divide?b.n:b.d));
            }
            return a;
        }
        Value sum(){
            Value a=product(true);
            while(peek().equals("+")||peek().equals("-")){
                boolean subtract=tokens.get(pos++).equals("-");
                Value b=product(false);
                // An additive percentage is relative to the current subtotal.
                BigInteger left=a.n.multiply(b.d),right=b.n.multiply(b.percent?a.n:a.d);
                a=new Value(subtract?left.subtract(right):left.add(right),a.d.multiply(b.d));
            }
            return a;
        }
        long cents(){
            Value a=sum();
            require(pos==tokens.size());
            BigInteger scaled=a.n.abs().multiply(BigInteger.valueOf(unit.scale)).add(a.d.shiftRight(1)).divide(a.d);
            require(scaled.compareTo(BigInteger.valueOf(99999999999999L))<=0);
            return a.n.signum()<0?-scaled.longValue():scaled.longValue();
        }
    }
    static String format(Date d,String pattern){return new SimpleDateFormat(pattern,Locale.US).format(d);}
    static String today(){return format(new Date(),"yyyy-MM-dd");}
    static Calendar calendar(String day){
        Calendar c=Calendar.getInstance();
        c.set(Integer.parseInt(day.substring(0,4)),Integer.parseInt(day.substring(5,7))-1,Integer.parseInt(day.substring(8,10)));
        return c;
    }
    static String step(String month,int n,int day){
        Calendar c=calendar(month+"-01");c.add(Calendar.MONTH,n);
        c.set(Calendar.DAY_OF_MONTH,Math.min(day,c.getActualMaximum(Calendar.DAY_OF_MONTH)));
        return format(c.getTime(),"yyyy-MM-dd");
    }
    static long[] totals(JSONObject b,String period) {
        long[] totals=new long[3];
        for(JSONObject x:items(b,"rows"))if(s(x,"d").startsWith(period)){
            String t=s(x,"type");totals[t.equals("income")?0:t.equals("expense")?1:2]+=amount(x);
        }
        return totals;
    }
    // The Home and More screens share one pass over all entries through the chosen month.
    static Map<String,Long> balances(JSONObject b,String ym){
        Map<String,Long> result=new LinkedHashMap<>();
        for(JSONObject account:items(b,"accounts"))
            result.put(s(account,"name"),account.optLong("opening"));
        for(JSONObject x:items(b,"rows")){
            if(x.optBoolean("excludeBalance",false)||s(x,"d").substring(0,7).compareTo(ym)>0)continue;
            String from=s(x,"from"),to=s(x,"to");
            if(!from.isEmpty())result.put(from,result.get(from)-amount(x));
            if(!to.isEmpty())result.put(to,result.get(to)+amount(x));
        }
        return result;
    }
    static boolean onHome(JSONObject account){
        return !account.optBoolean("hiddenOnHome",false);
    }
    static void showOnHome(JSONObject account,boolean visible){
        if(visible)account.remove("hiddenOnHome");
        else set(account,"hiddenOnHome",true);
    }
    static Map<String,Long> homeBalances(JSONObject book,String month){
        // Apply both legs of every transfer before filtering the display.
        Map<String,Long> amounts=balances(book,month);
        for(JSONObject a:items(book,"accounts"))if(!onHome(a))amounts.remove(s(a,"name"));
        return amounts;
    }
    static ArrayList<String> homeNames(JSONObject book){
        ArrayList<String> names=new ArrayList<>();
        for(JSONObject account:items(book,"accounts"))if(onHome(account))names.add(s(account,"name"));
        return names;
    }
    static void reorderHome(JSONObject book,List<String> names){
        ArrayList<String> order=new ArrayList<>();
        Iterator<String> visible=names.iterator();
        for(JSONObject account:items(book,"accounts"))
            order.add(onHome(account)?visible.next():s(account,"name"));
        if(visible.hasNext())throw new IllegalArgumentException("Account list changed");
        reorderAccounts(book,order);
    }
    // A display preference only. Never write masked values to the book or a backup.
    static String balanceText(long cents,boolean masked){
        return masked?"••••••":money(cents);
    }
    static long totalBalance(Map<String,Long> balances){
        long total=0;
        for(long value:balances.values())total+=value;
        return total;
    }
    static ArrayList<String> accountNames(JSONObject book){
        return new ArrayList<>(index(book,"accounts").keySet());
    }
    static void reorderAccounts(JSONObject book,List<String> order){
        Map<String,Object> accounts=index(book,"accounts");
        if(order.size()!=accounts.size()||!accounts.keySet().equals(new HashSet<>(order)))
            throw new IllegalArgumentException("Account list changed");
        JSONArray ordered=new JSONArray();
        for(String name:order)ordered.put(accounts.get(name));
        set(book,"accounts",ordered);
    }
    // An append or removal alone is not a reorder. Preserve the other device's edits.
    private static boolean changedOrder(Set<String> base,Set<String> side){
        LinkedHashSet<String> expected=new LinkedHashSet<>(base);
        expected.retainAll(side);expected.addAll(side);
        return !new ArrayList<>(expected).equals(new ArrayList<>(side));
    }
    private static boolean localOrder(Set<String> base,Set<String> mine,Set<String> theirs,int prefer){
        if(!changedOrder(base,mine))return false;
        if(!changedOrder(base,theirs))return true;
        List<String> m=new ArrayList<>(mine),t=new ArrayList<>(theirs);
        m.retainAll(theirs);t.retainAll(mine);
        if(m.equals(t))return false;
        if(prefer==0)throw new Conflict("account order");
        return prefer==1;
    }
    static boolean matchesAccount(JSONObject row,String name){
        return name.isEmpty()||name.equals(s(row,"from"))||name.equals(s(row,"to"));
    }
    static String name(Object x,String key){
        if(x instanceof String)return (String)x;
        JSONObject o=(JSONObject)x;
        if(key.equals("accounts"))return s(o,"name");
        if(key.equals("budgets"))return s(o,"ym")+s(o,"cat");
        return s(o,"id");
    }
    static Map<String,Object> index(JSONObject b,String key){
        Map<String,Object> m=new LinkedHashMap<>();
        JSONArray a=list(b,key);
        for(int i=0;i<a.length();i++)m.put(name(a.opt(i),key),a.opt(i));
        return m;
    }
    static void replace(JSONObject b,String k,JSONObject x,boolean remove){
        Map<String,Object> m=index(b,k);
        if(remove)m.remove(name(x,k));else m.put(name(x,k),x);
        set(b,k,new JSONArray(m.values()));
    }
    static boolean equal(Object a,Object b){
        if(a==b)return true;
        if(a instanceof JSONObject&&b instanceof JSONObject){
            JSONObject x=(JSONObject)a,y=(JSONObject)b;
            if(x.length()!=y.length())return false;
            Iterator<String> it=x.keys();
            while(it.hasNext()){String k=it.next();if(!equal(x.opt(k),y.opt(k)))return false;}
            return true;
        }
        if(a instanceof JSONArray&&b instanceof JSONArray){
            JSONArray x=(JSONArray)a,y=(JSONArray)b;
            if(x.length()!=y.length())return false;
            for(int i=0;i<x.length();i++)if(!equal(x.opt(i),y.opt(i)))return false;
            return true;
        }
        return a!=null&&b!=null&&a.toString().equals(b.toString())&&(a instanceof String)==(b instanceof String);
    }
    static class Conflict extends RuntimeException{
        Conflict(String field){super(field);}
    }
    static Object choose(Object base,Object mine,Object theirs,String field,int prefer){
        if(equal(mine,theirs)||equal(base,theirs))return mine;
        if(equal(base,mine))return theirs;
        if(prefer==0)throw new Conflict(field);
        return prefer==1?mine:theirs;
    }
    // Merge visibility independently of concurrent balance and credit edits.
    static Object mergeAccount(JSONObject base,JSONObject mine,JSONObject theirs,int prefer){
        if(base==null||mine==null||theirs==null||onHome(mine)==onHome(theirs)&&onHome(mine)==onHome(base))
            return choose(base,mine,theirs,"accounts",prefer);
        boolean visible=onHome(mine)==onHome(base)?onHome(theirs):onHome(mine);
        JSONObject b=copy(base),m=copy(mine),t=copy(theirs);
        showOnHome(b,visible);showOnHome(m,visible);showOnHome(t,visible);
        return choose(b,m,t,"accounts",prefer);
    }
    private static final java.util.regex.Pattern ENTRY_EDGES=java.util.regex.Pattern.compile("^[\\s\\p{Z}\\uFEFF]+|[\\s\\p{Z}\\uFEFF]+$");
    static String entryText(String value){
        return ENTRY_EDGES.matcher(Normalizer.normalize(value,Normalizer.Form.NFC)).replaceAll("");
    }
    static String entryKey(String value){return entryText(value).toLowerCase(Locale.ROOT);}
    // A suggestion is identified by its type, category and optional description.
    // A hidden key prevents historical transactions or built-ins from recreating a removed suggestion.
    private static List<String> suggestionKey(String type,String cat,String sub){
        return Arrays.asList(type,entryKey(cat),entryKey(sub));
    }
    private static class Suggestions extends LinkedHashMap<List<String>,JSONObject>{
        Suggestions(JSONObject book,String field){
            for(JSONObject x:items(book,field))putIfAbsent(suggestionKey(s(x,"type"),s(x,"cat"),s(x,"sub")),x);
        }
        boolean masks(List<String> key){
            return containsKey(key)||containsKey(Arrays.asList(key.get(0),key.get(1),""));
        }
        void record(String type,String cat,String sub){
            validateSuggestion(cat,200);
            if(!sub.isEmpty())validateSuggestion(sub,150);
            put(suggestionKey(type,cat,sub),obj("type",type,"cat",cat,"sub",sub));
        }
    }
    // Only the selected standard is synced. The suggestion lists remain local.
    private static volatile JSONObject household,international,starterAccounts;
    private static JSONObject packagedDefaults(Supplier<InputStream> source){
        try{
            return new JSONObject(new String(read(source.get(),1_000_000),StandardCharsets.UTF_8));
        }catch(IOException|JSONException e){
            // A damaged resource must not prevent opening a ledger.
            return new JSONObject();
        }
    }
    static synchronized void loadHousehold(Supplier<InputStream> source){
        if(household==null)household=packagedDefaults(source);
    }
    static synchronized void loadFreshDefaults(Supplier<InputStream> options,Supplier<InputStream> accounts){
        if(international!=null)return;
        starterAccounts=packagedDefaults(accounts);
        international=packagedDefaults(options);
    }
    static String entryStandard(JSONObject book){
        return "international".equals(s(book,"entryStandard"))?"international":"bd";
    }
    static List<String> starterNames(String standard){
        List<String> result=new ArrayList<>();
        JSONArray names=starterAccounts==null?null:starterAccounts.optJSONArray(standard);
        if(names!=null)for(int i=0;i<names.length();i++)result.add(names.optString(i));
        return result;
    }
    static JSONObject withEntryStandard(JSONObject original,String standard,boolean initial){
        return withEntryStandard(original,standard,initial,unit(original).code);
    }
    static JSONObject withEntryStandard(JSONObject original,String standard,boolean initial,String currency){
        if(!"bd".equals(standard)&&!"international".equals(standard))
            throw new IllegalArgumentException("Choose a suggestion list.");
        if(initial&&!equal(original,blank()))throw new IllegalArgumentException("The ledger is no longer empty.");
        if(currency==null||!currencies.containsKey(currency))throw new IllegalArgumentException("Choose a currency.");
        if(initial?standard.equals("bd")&&!currency.equals("BDT"):!unit(original).code.equals(currency))
            throw new IllegalArgumentException("You can only choose a currency in International setup.");
        if(standard.equals(s(original,"entryStandard")))return original;
        JSONObject next=copy(original);
        set(next,"entryStandard",standard);
        if(initial){
            if(!currency.equals("BDT")){
                set(next,"version",2);
                set(next,"currency",currency);
            }
            List<String> names=starterNames(standard);
            if(!names.contains("Cash"))throw new IllegalArgumentException("Starter accounts unavailable.");
            JSONArray accounts=new JSONArray();
            for(String name:names)accounts.put(obj("name",name,"opening",0));
            set(next,"accounts",accounts);
            set(next,"primary","Cash");
        }
        return next;
    }
    static LinkedHashMap<String,LinkedHashSet<String>> entryCatalog(JSONObject book,String type){
        Suggestions hidden=new Suggestions(book,"hiddenEntryItems");
        Map<String,String> names=new LinkedHashMap<>();
        Map<String,Map<String,String>> children=new HashMap<>();
        BiConsumer<String,String> add=(category,description)->{
            String cat=entryText(category),sub=entryText(description);
            String key=cat.toLowerCase(Locale.ROOT);
            if(cat.isEmpty()||hidden.containsKey(Arrays.asList(type,key,"")))return;
            names.putIfAbsent(key,cat);
            String child=sub.toLowerCase(Locale.ROOT);
            if(!sub.isEmpty()&&!hidden.containsKey(Arrays.asList(type,key,child)))
                children.computeIfAbsent(key,k->new LinkedHashMap<>()).putIfAbsent(child,sub);
        };
        // Explicit labels win over spelling variants in past entries, plans, and defaults.
        for(String field:new String[]{"entryItems","rows","plans"})for(JSONObject x:items(book,field)){
            if(type.equals(s(x,"type")))add.accept(s(x,"cat"),s(x,"sub"));
        }
        JSONObject source=entryStandard(book).equals("international")?international:household;
        JSONObject groups=source==null?null:source.optJSONObject(type);
        if(groups==null||groups.length()==0){
            JSONObject fallback=source==international?household:international;
            if(fallback!=null)groups=fallback.optJSONObject(type);
        }
        if(groups!=null)for(Iterator<String> it=groups.keys();it.hasNext();){
            String cat=it.next();
            JSONArray descriptions=groups.optJSONArray(cat);
            if(descriptions==null)continue;
            add.accept(cat,"");
            for(int i=0;i<descriptions.length();i++)add.accept(cat,descriptions.optString(i,""));
        }
        if(groups==null||groups.length()==0){
            String defaults=type.equals("expense")?"Food,Groceries,Transportation,Shopping,Health,Education,Bills,House Rent,Entertainment,Other":
                type.equals("income")?"Salary,Business,Bonus,Interest,Refund,Other":"";
            for(String cat:defaults.split(","))add.accept(cat,"");
        }
        LinkedHashMap<String,LinkedHashSet<String>> result=new LinkedHashMap<>();
        for(Map.Entry<String,String> e:names.entrySet())
            result.put(e.getValue(),new LinkedHashSet<>(children.getOrDefault(e.getKey(),Collections.emptyMap()).values()));
        return result;
    }
    static LinkedHashSet<String> entryChoices(JSONObject book,String key,String type,String category){
        LinkedHashMap<String,LinkedHashSet<String>> catalog=entryCatalog(book,type);
        if(key.equals("cat"))return new LinkedHashSet<>(catalog.keySet());
        String filter=category==null?null:entryKey(category);
        Map<String,String> labels=new LinkedHashMap<>();
        for(Map.Entry<String,LinkedHashSet<String>> group:catalog.entrySet())
            if(filter==null||filter.equals(entryKey(group.getKey())))
                for(String sub:group.getValue())labels.putIfAbsent(entryKey(sub),sub);
        return new LinkedHashSet<>(labels.values());
    }
    private static void validateSuggestion(String value,int limit){
        if(value.isEmpty()||value.length()>limit||value.indexOf('\r')>=0||value.indexOf('\n')>=0||value.indexOf(0)>=0)
            throw new IllegalArgumentException("Use a single line with 1 to "+limit+" characters.");
    }
    private static String matchingName(Collection<String> names,String value){
        String key=entryKey(value);
        for(String name:names)if(entryKey(name).equals(key))return name;
        return null;
    }
    private static JSONObject withSuggestions(JSONObject book,Suggestions saved,Suggestions hidden){
        JSONObject next=copy(book);
        set(next,"entryItems",new JSONArray(saved.values()));
        if(!hidden.isEmpty()||book.has("hiddenEntryItems"))set(next,"hiddenEntryItems",new JSONArray(hidden.values()));
        return next;
    }
    static JSONObject addSavedItem(JSONObject book,String type,String cat,String sub){
        if(!"expense".equals(type)&&!"income".equals(type))throw new IllegalArgumentException("Choose Income or Expense.");
        Map<String,LinkedHashSet<String>> catalog=entryCatalog(book,type);
        String current=matchingName(catalog.keySet(),cat);
        cat=current==null?entryText(cat):current;
        validateSuggestion(cat,current==null?50:200);
        if(!sub.isEmpty()){
            sub=entryText(sub);validateSuggestion(sub,150);
            String child=current==null?null:matchingName(catalog.get(current),sub);
            if(child!=null)sub=child;
        }
        Suggestions saved=new Suggestions(book,"entryItems"),hidden=new Suggestions(book,"hiddenEntryItems");
        List<String> key=suggestionKey(type,cat,sub);
        if(saved.containsKey(key)&&!hidden.masks(key))return book;
        hidden.remove(suggestionKey(type,cat,""));hidden.remove(key);
        saved.record(type,cat,sub);
        return withSuggestions(book,saved,hidden);
    }
    // A null replacement deletes the selection. Only the two suggestion lists are touched.
    static JSONObject changeEntryItem(JSONObject book,String type,String cat,String sub,String replacement){
        if(!"expense".equals(type)&&!"income".equals(type))throw new IllegalArgumentException("Choose Income or Expense.");
        Map<String,LinkedHashSet<String>> catalog=entryCatalog(book,type);
        boolean category=sub.isEmpty();
        cat=matchingName(catalog.keySet(),cat);
        if(cat==null||(!category&&(sub=matchingName(catalog.get(cat),sub))==null))
            throw new IllegalArgumentException("This item has changed. Reopen the list.");
        String previous=category?cat:sub;
        if(replacement!=null){
            replacement=entryText(replacement);
            validateSuggestion(replacement,category?50:150);
            if(previous.equals(replacement))return book;
            String existing=matchingName(category?catalog.keySet():catalog.get(cat),replacement);
            if(existing!=null&&!existing.equals(previous))throw new IllegalArgumentException("That name is already in use.");
        }
        Suggestions saved=new Suggestions(book,"entryItems"),hidden=new Suggestions(book,"hiddenEntryItems");
        if(category){
            String oldKey=entryKey(cat);
            saved.keySet().removeIf(key->key.get(0).equals(type)&&key.get(1).equals(oldKey));
            // Preserve a category even when it was inferred from its last description.
            List<String> labels=new ArrayList<>(catalog.get(cat));
            labels.add(0,"");
            for(String child:labels){
                if(replacement==null||!oldKey.equals(entryKey(replacement)))hidden.record(type,cat,child);
                if(replacement!=null){
                    hidden.remove(suggestionKey(type,replacement,child));
                    saved.record(type,replacement,child);
                }
            }
        }else{
            saved.remove(suggestionKey(type,cat,sub));
            saved.record(type,cat,"");
            if(replacement==null||!entryKey(sub).equals(entryKey(replacement)))hidden.record(type,cat,sub);
            if(replacement!=null){
                hidden.remove(suggestionKey(type,cat,replacement));
                saved.record(type,cat,replacement);
            }
        }
        return withSuggestions(book,saved,hidden);
    }
    private static Suggestions mergeSuggestions(JSONObject base,JSONObject mine,JSONObject theirs,String field){
        Suggestions b=new Suggestions(base,field),m=new Suggestions(mine,field),t=new Suggestions(theirs,field);
        // Keep independent additions, but never union an unchanged device's copy back into a deletion.
        Set<List<String>> keys=new LinkedHashSet<>(t.keySet());keys.addAll(m.keySet());
        for(List<String> key:keys){
            if(b.containsKey(key)&&(!m.containsKey(key)||!t.containsKey(key)))t.remove(key);
            else if(!t.containsKey(key)||equal(t.get(key),b.get(key)))t.put(key,m.get(key));
        }
        return t;
    }
    static JSONObject merge(JSONObject base,JSONObject mine,JSONObject theirs,int prefer){
        Unit local=unit(mine),online=unit(theirs);
        if(!local.code.equals(online.code)){
            if(equal(base,blank())){
                if(equal(base,mine))return theirs;
                if(equal(base,theirs))return mine;
            }
            if(prefer==0)throw new Conflict("currency (phone "+local.code+", online "+online.code+", whole ledger)");
            return prefer==1?mine:theirs;
        }
        // Offline first setup can meet a different setup or an existing online
        // ledger. Do not silently combine the starter accounts from both sides.
        if(!equal(mine.opt("entryStandard"),theirs.opt("entryStandard"))&&equal(base,blank())
                &&!equal(mine,base)&&!equal(theirs,base)
                &&((mine.has("entryStandard")&&!equal(mine.opt("accounts"),base.opt("accounts")))
                ||(theirs.has("entryStandard")&&!equal(theirs.opt("accounts"),base.opt("accounts"))))){
            if(prefer==0)throw new Conflict("starter accounts (whole ledger)");
            return prefer==1?mine:theirs;
        }
        JSONObject out=obj("version",mine.optInt("version",1));
        if(mine.has("currency"))set(out,"currency",local.code);
        Suggestions hidden=mergeSuggestions(base,mine,theirs,"hiddenEntryItems");
        if(mine.has("hiddenEntryItems")||theirs.has("hiddenEntryItems"))set(out,"hiddenEntryItems",new JSONArray(hidden.values()));
        if(mine.has("entryItems")||theirs.has("entryItems")){
            Suggestions saved=mergeSuggestions(base,mine,theirs,"entryItems");
            saved.keySet().removeIf(hidden::masks);
            set(out,"entryItems",new JSONArray(saved.values()));
        }
        for(String f:new String[]{"profile","primary","pinned","entryStandard"})
            set(out,f,choose(base.opt(f),mine.opt(f),theirs.opt(f),f,prefer));
        for(String f:new String[]{"accounts","rows","budgets","plans","deleted"}){
            Map<String,Object> b=index(base,f),m=index(mine,f),t=index(theirs,f);
            Set<String> keys=new LinkedHashSet<>();
            if(f.equals("accounts")&&localOrder(b.keySet(),m.keySet(),t.keySet(),prefer))keys.addAll(m.keySet());
            keys.addAll(t.keySet());keys.addAll(m.keySet());
            JSONArray ar=new JSONArray();
            Set<String> rows=f.equals("deleted")?index(out,"rows").keySet():Collections.<String>emptySet();
            for(String k:keys){
                Object x=f.equals("accounts")
                    ?mergeAccount((JSONObject)b.get(k),(JSONObject)m.get(k),(JSONObject)t.get(k),prefer)
                    :choose(b.get(k),m.get(k),t.get(k),f,prefer);
                if(x!=null&&!rows.contains(k))ar.put(x);
            }
            set(out,f,ar);
        }
        Set<String> names=index(out,"accounts").keySet();
        boolean valid=names.contains(s(out,"primary"));
        Set<String> normalized=new HashSet<>();
        for(String n:names)valid&=normalized.add(n.toLowerCase(Locale.ROOT));
        for(String f:new String[]{"rows","plans","pinned"})for(JSONObject x:items(out,f))
            for(String k:new String[]{"from","to"})if(!s(x,k).isEmpty()&&!names.contains(s(x,k)))valid=false;
        if(!valid){
            if(prefer==0)throw new Conflict("linked accounts (whole ledger)");
            return prefer==1?mine:theirs;
        }
        return out;
    }
    static byte[] read(InputStream stream,int limit)throws IOException{
        try{
            ByteArrayOutputStream buf=new ByteArrayOutputStream();byte[] bytes=new byte[16384];int n;
            while((n=stream.read(bytes))!=-1){if(buf.size()+n>limit)throw new IOException("Size limit");buf.write(bytes,0,n);}
            return buf.toByteArray();
        }finally{stream.close();}
    }
    static JSONObject decrypt(byte[] bytes,SecretKey key)throws Exception{
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE,key,new GCMParameterSpec(128,bytes,0,12));
        byte[] plain=c.doFinal(bytes,12,bytes.length-12);
        return parse(new String(read(new GZIPInputStream(new ByteArrayInputStream(plain)),30000000),"UTF-8"));
    }
}
