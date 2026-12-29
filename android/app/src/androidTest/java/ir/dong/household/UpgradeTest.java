package ir.dong.household;

import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.json.JSONArray;
import org.json.JSONObject;
import static org.junit.Assert.*;

/** Isolated synthetic data for in-place upgrade validation only. Never ship seeded finance records. */
@RunWith(AndroidJUnit4.class)
public class UpgradeTest {
 private void exportSnapshot(DongDatabase db,String phase) throws Exception {
  android.content.Context ctx=InstrumentationRegistry.getInstrumentation().getTargetContext();
  JSONObject state=new JSONObject();
  state.put("house",db.get());
  state.put("travel",new LegacyArchive(db).getTravel());
  state.put("houseBackups",db.list());
  state.put("travelBackups",new LegacyArchive(db).listTravelBackups());
  JSONArray ledger=new JSONArray(),contracts=new JSONArray();
  try(android.database.Cursor c=db.getReadableDatabase().rawQuery(
    "SELECT id,kind,date,amount_toman,payload,revision FROM ledger_events ORDER BY id",null)){
    while(c.moveToNext())ledger.put(new JSONArray().put(c.getString(0)).put(c.getString(1))
      .put(c.getString(2)).put(c.getLong(3)).put(new JSONObject(c.getString(4))).put(c.getInt(5)));
  }
  try(android.database.Cursor c=db.getReadableDatabase().rawQuery(
    "SELECT id,payload,revision FROM installment_contracts ORDER BY id",null)){
    while(c.moveToNext())contracts.put(new JSONArray().put(c.getString(0))
      .put(new JSONObject(c.getString(1))).put(c.getInt(2)));
  }
  state.put("ledgerRows",ledger).put("contractRows",contracts);
  java.io.File folder=new java.io.File(ctx.getFilesDir(),"backups");
  java.io.File[] files=folder.listFiles();
  JSONArray backups=new JSONArray();
  if(files!=null){
   java.util.Arrays.sort(files,java.util.Comparator.comparing(java.io.File::getName));
   for(java.io.File file:files){
    byte[] bytes=java.nio.file.Files.readAllBytes(file.toPath());
    byte[] digest=java.security.MessageDigest.getInstance("SHA-256").digest(bytes);
    StringBuilder hash=new StringBuilder();
    for(byte b:digest)hash.append(String.format(java.util.Locale.ROOT,"%02x",b&255));
    backups.put(new JSONObject().put("name",file.getName()).put("sha256",hash.toString()));
   }
  }
  state.put("privateBackupFiles",backups);
  java.io.File destination=new java.io.File(ctx.getExternalFilesDir(null),"dong-upgrade-"+phase+".json");
  java.nio.file.Files.write(destination.toPath(),state.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));
  assertTrue("Upgrade evidence file must exist",destination.isFile()&&destination.length()>0);
 }
 @Test public void seedOriginal() throws Exception {
  DongDatabase db=new DongDatabase(InstrumentationRegistry.getInstrumentation().getTargetContext());
  JSONObject current=db.get();
  assertNotNull("Baseline app must initialize financial SQLite first",current);
  JSONObject store=current.getJSONObject("store");
  assertEquals(3,store.getInt("version"));
  store.put("openingBalance",1000000);
  JSONArray events=store.getJSONArray("events");
  assertEquals(0,events.length());
  events.put(new JSONObject().put("id","upgrade-purchase").put("kind","purchase")
   .put("date","2026-10-30").put("amount",10001).put("accountId","fund")
   .put("paidById","").put("category","میوه").put("creditPeriod","1405/08")
   .put("description","synthetic upgrade check"));
  JSONArray installments=new JSONArray();
  installments.put(new JSONObject().put("id","upgrade-i1").put("dueDate","2026-10-30").put("amount",40000));
  store.getJSONArray("plans").put(new JSONObject().put("id","upgrade-plan")
   .put("title","Synthetic family purchase").put("provider","سایر")
   .put("creditOwnerId","ahmad").put("category","میوه").put("createdDate","2026-10-29")
   .put("total",40000).put("installments",installments));
  events.put(new JSONObject().put("id","upgrade-pay").put("kind","payment")
   .put("date","2026-10-30").put("amount",5000).put("installmentId","upgrade-i1")
   .put("accountId","fund").put("paidById","").put("fundedBy","fund")
   .put("creditPeriod","1405/08").put("description","synthetic partial installment"));
  db.commit(store,current.getInt("revision"),false,"upgrade-seed","synthetic regression");
  JSONArray participants=new JSONArray().put(new JSONObject().put("id","traveler1").put("name","همسفر تست"));
  JSONArray expenses=new JSONArray().put(new JSONObject().put("id","trip-exp1")
   .put("date","2026-10-30").put("amount",101).put("category","بنزین")
   .put("paidBy","traveler1").put("forMembers",new JSONArray().put("traveler1"))
   .put("note","synthetic upgrade"));
  JSONObject trip=new JSONObject().put("id","upgrade-trip").put("name","سفر آزمون ارتقا")
   .put("kind","family").put("date","2026-10-30")
   .put("participants",participants).put("expenses",expenses)
   .put("settlements",new JSONArray());
  new LegacyArchive(db).saveTravel(new JSONObject().put("version",1).put("trips",new JSONArray().put(trip)),0);
  assertEquals(2,db.get().getJSONObject("store").getJSONArray("events").length());
  assertEquals(1,new LegacyArchive(db).getTravel().getJSONObject("travel").getJSONArray("trips").length());
  exportSnapshot(db,"before");
 }
 @Test public void verifyAfterUpdate() throws Exception {
  DongDatabase db=new DongDatabase(InstrumentationRegistry.getInstrumentation().getTargetContext());
  JSONObject current=db.get();
  assertNotNull(current);
  assertEquals(1,current.getInt("revision"));
  JSONObject store=current.getJSONObject("store");
  assertEquals(1000000,store.getInt("openingBalance"));
  assertEquals(2,store.getJSONArray("events").length());
  assertEquals("upgrade-purchase",store.getJSONArray("events").getJSONObject(0).getString("id"));
  assertEquals("upgrade-pay",store.getJSONArray("events").getJSONObject(1).getString("id"));
  assertEquals(1,store.getJSONArray("plans").length());
  assertEquals("upgrade-plan",store.getJSONArray("plans").getJSONObject(0).getString("id"));
  JSONObject travel=new LegacyArchive(db).getTravel();
  assertEquals(1,travel.getInt("revision"));
  JSONArray trips=travel.getJSONObject("travel").getJSONArray("trips");
  assertEquals(1,trips.length());
  assertEquals("upgrade-trip",trips.getJSONObject(0).getString("id"));
  assertEquals(101,trips.getJSONObject(0).getJSONArray("expenses").getJSONObject(0).getInt("amount"));
  assertTrue("Travel backup must survive upgrade",new LegacyArchive(db).listTravelBackups().length()>=1);
  String phase=InstrumentationRegistry.getArguments().getString("snapshot","after");
  if(!phase.equals("after")&&!phase.equals("after-reopen"))throw new IllegalArgumentException("Invalid snapshot phase");
  exportSnapshot(db,phase);
 }
}

