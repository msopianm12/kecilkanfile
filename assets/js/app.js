/* KecilkanFile — JavaScript aplikasi (dimuat di akhir <body>).
   Urutan bagian sama seperti sebelum dipisah dari index.html:
   1) penutup splash  2) aplikasi kompres  3) gerak landing
   4) gerak maskot footer. */

(function(){
  var s=document.getElementById("kfSplash");
  if(!s)return;
  if(!document.documentElement.classList.contains("kf-intro")){s.remove();return;}
  setTimeout(function(){s.style.pointerEvents="none";},1280);
  setTimeout(function(){
    try{sessionStorage.setItem("kf_intro_seen","1");}catch(e){}
    s.remove();
    document.documentElement.classList.remove("kf-intro");
  },1300);
})();

/* ============================================================
   KecilkanFile — aplikasi statis, TANPA backend/server.
   Semua pemrosesan (kompres, pratinjau, ZIP) berjalan lokal di
   browser pengguna; file tidak pernah dikirim ke mana pun.
   Satu-satunya permintaan jaringan adalah font Google Fonts.
   Pustaka kompres (pdf.js, pdf-lib, JSZip) disertakan lokal di
   folder assets/ dan dimuat malas hanya saat dibutuhkan.

   Peta kode (cari penanda "=================" untuk melompat):
   tema & toast · util & unduhan · batas keamanan · pustaka lokal
   · metadata gambar · periksa isi file · pengaturan mode/target
   · menu alat · mesin gambar · mesin PDF · mesin Word/PPT
   · daftar file & proses · pratinjau hasil (slider gambar,
     halaman PDF, isi Word/PPT) · render & alur kompres
   · navigasi layar · playground · menu mobile & footer
   ============================================================ */
(function(){
"use strict";
var $=function(id){return document.getElementById(id);};

/* ================= tema ================= */
var root=document.documentElement;
function setTheme(t){
  root.setAttribute("data-theme",t);
  try{localStorage.setItem("kf_theme",t);}catch(e){}
}
/* tema awal sudah dipasang skrip di <head> dari localStorage; default light cream hangat */
if(root.getAttribute("data-theme")!=="dark")root.setAttribute("data-theme","light");
$("themeBtn").addEventListener("click",function(){
  setTheme(root.getAttribute("data-theme")==="dark"?"light":"dark");
});

/* ================= toast ================= */
var toastTimer=null;
function toast(msg){
  var el=$("toast");el.textContent=msg;el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer=setTimeout(function(){el.classList.remove("show");},3400);
}

/* ================= util ================= */
function formatBytes(n){
  if(n==null||isNaN(n))return "—";
  if(n<1024)return n+" B";
  var units=["KB","MB","GB"],v=n/1024,i=0;
  while(v>=1024&&i<units.length-1){v/=1024;i++;}
  var s=v>=100?v.toFixed(0):v>=10?v.toFixed(1):v.toFixed(2);
  return s.replace(".",",")+" "+units[i];
}
function extOf(name){
  var m=/\.([a-z0-9]+)$/i.exec(name||"");
  return m?m[1].toLowerCase():"";
}
function baseOf(name){return (name||"file").replace(/\.[^.]+$/,"");}
function kindOf(file){
  var e=extOf(file.name);
  if(e==="pdf")return "pdf";
  if(e==="jpg"||e==="jpeg"||e==="png"||e==="webp")return "gambar";
  if(e==="pptx")return "ppt";
  if(e==="docx")return "word";
  return null;
}
function badgeFor(file){
  var e=extOf(file.name).toUpperCase()||"?";
  var map={PDF:"#e2574c",PPTX:"#ed6c47",DOCX:"#2b579a",JPG:"#3b82c4",JPEG:"#3b82c4",PNG:"#3b82c4",WEBP:"#3b82c4"};
  return {label:e.length>4?e.slice(0,4):e,color:map[e]||"#5b6b7f",kind:kindOf(file)};
}
/* ================= simpan hasil =================
   Di dalam bingkai (iframe sandbox tanpa allow-downloads, seperti
   tautan publik Muse) Chrome MEMBLOKIR unduhan anchor blob diam-diam:
   tulisan tombol berubah tapi file tidak pernah sampai. Karena itu:
   - di dalam bingkai + Web Share API tersedia: tombol jadi
     "Simpan file" dan membuka lembar bagikan Android, pengguna
     memilih Simpan ke perangkat / Files / Galeri. Ini jalur utama
     di HP dalam bingkai;
   - cadangan selalu ada tombol kecil "Buka file": blob dibuka di
     tab baru untuk disimpan manual (tekan lama / menu browser);
   - di luar bingkai (desktop / domain sendiri, mis. Vercel):
     tombol utama adalah anchor unduh ASLI di DOM (href blob +
     atribut download) yang diklik pengguna sendiri, tanpa
     target="_blank" dan tanpa klik programatis. URL blob-nya
     dibuat sekali per hasil dan TIDAK dicabut saat diklik maupun
     saat pratinjau dibuat; hanya dicabut bila hasil diganti,
     file dihapus, atau daftar dibersihkan. Mencabut URL yang
     masih dipakai anchor membuat Chrome Android gagal mengunduh
     dengan pesan "Kesalahan jaringan" walau file-nya ada di
     memori. Di sampingnya ada tombol cadangan "Simpan / Bagikan"
     (Web Share API) bila didukung, untuk jalur simpan kedua.
   Umpan balik mengikuti hasil nyata: tidak ada klaim "unduhan
   dimulai" sebelum terbukti, dan batal share bukan error. */
var IN_FRAME=(function(){
  try{return window.self!==window.top;}catch(e){return true;}
})();
var MIME_BY_EXT={
  pdf:"application/pdf",
  docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx:"application/vnd.openxmlformats-officedocument.presentationml.presentation",
  jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",webp:"image/webp",
  zip:"application/zip"
};
function mimeForBlob(blob,name){
  if(blob&&blob.type)return blob.type;
  return MIME_BY_EXT[extOf(name)]||"application/octet-stream";
}
function fileForShare(blob,name){
  try{return new File([blob],name,{type:mimeForBlob(blob,name)});}
  catch(e){return null;}
}
function canShareThisFile(file){
  try{
    return !!(file&&navigator.share&&navigator.canShare&&
      navigator.canShare({files:[file]}));
  }catch(e){return false;}
}
var shareProbeCache=false;
function shareSupported(){
  /* Hanya hasil positif yang di-cache; probe negatif diulang
     supaya label tidak terkunci salah sejak render pertama. */
  if(!shareProbeCache){
    shareProbeCache=canShareThisFile(
      fileForShare(new Blob(["x"],{type:"application/zip"}),"probe.zip"));
  }
  return shareProbeCache;
}
/* Share jadi jalur utama hanya di dalam bingkai; di luar bingkai
   unduhan anchor asli yang utama dan share jadi tombol cadangan
   "Simpan / Bagikan" di sebelahnya. */
function itemCanShare(item){
  if(item._shareCheckedFor!==item.resultBlob){
    item._shareCheckedFor=item.resultBlob;
    item._canShare=canShareThisFile(fileForShare(item.resultBlob,resultName(item)));
  }
  return item._canShare;
}
function itemShareRoute(item){
  return IN_FRAME&&itemCanShare(item);
}
/* Satu URL blob per hasil, dibuat sekali dan dipakai ulang oleh
   anchor unduh kartu hasil maupun modal pratinjau. URL lama hanya
   dicabut bila blob hasilnya benar-benar berganti. */
function ensureDownloadUrl(item){
  if(!item||!item.resultBlob)return null;
  if(item.downloadUrl&&item.downloadBlob===item.resultBlob)return item.downloadUrl;
  if(item.downloadUrl)URL.revokeObjectURL(item.downloadUrl);
  item.downloadBlob=item.resultBlob;
  item.downloadUrl=URL.createObjectURL(item.resultBlob);
  return item.downloadUrl;
}
function flashButton(el,text){
  if(!el)return;
  if(!el.dataset.saveOriginal)el.dataset.saveOriginal=el.innerHTML;
  el.classList.add("downloaded");
  el.textContent=text;
  clearTimeout(el._saveTimer);
  el._saveTimer=setTimeout(function(){restoreButton(el);},2800);
}
function restoreButton(el){
  if(!el)return;
  clearTimeout(el._saveTimer);
  if(el.dataset.saveOriginal){
    if(el.isConnected)el.innerHTML=el.dataset.saveOriginal;
    delete el.dataset.saveOriginal;
  }
  el.classList.remove("downloaded");
}
/* Anchor unduh programatis, hanya jalur terakhir bila anchor asli
   di DOM tidak tersedia. Tanpa target="_blank": di Chrome Android
   kombinasi download + _blank pada blob bisa gagal sebagai
   "Kesalahan jaringan". URL blob tidak dicabut cepat; ditahan
   minimal 10 menit supaya HP lambat sempat menyalin file besar. */
function anchorDownload(blob,name,url){
  var ownUrl=!url;
  url=url||URL.createObjectURL(blob);
  var a=document.createElement("a");
  a.href=url;a.download=name;
  a.style.display="none";
  document.body.appendChild(a);
  a.click();
  setTimeout(function(){a.remove();},1000);
  if(ownUrl)setTimeout(function(){URL.revokeObjectURL(url);},600000);
}
/* Umpan balik untuk anchor unduh asli yang diklik pengguna.
   Browser tidak memberi tahu halaman apakah unduhan benar-benar
   tersimpan, jadi jangan mengklaim berhasil; sebutkan jalur
   cadangannya apa adanya. */
function anchorFeedback(el,hasShare){
  flashButton(el,"Mencoba unduh…");
  toast(hasShare
    ? "Unduhan dicoba lewat browser. Kalau gagal atau muncul Kesalahan jaringan, ketuk Simpan / Bagikan."
    : "Unduhan dicoba lewat browser. Kalau tidak jalan, ketuk Buka file lalu simpan manual dari tab baru.");
}
/* Cadangan: buka blob di tab baru. Tanpa noopener supaya nilai
   baliknya bisa dicek (popup yang diblokir mengembalikan null);
   opener diputus manual setelah tab terbuka. */
function openBlobFile(blob,name,url,retryLabel){
  var ownUrl=!url;
  url=url||URL.createObjectURL(blob);
  var w=null;
  try{w=window.open(url,"_blank");}catch(e){w=null;}
  if(w){
    try{w.opener=null;}catch(e){}
    toast("File dibuka di tab baru. Tekan lama gambarnya, atau pakai menu browser di tab itu, untuk menyimpan.");
    if(ownUrl)setTimeout(function(){URL.revokeObjectURL(url);},600000);
    return true;
  }
  if(ownUrl)setTimeout(function(){URL.revokeObjectURL(url);},600000);
  toast(retryLabel
    ? "File sudah siap. Ketuk "+retryLabel+" sekali lagi untuk membukanya."
    : "Tab baru diblokir browser di sini. Pakai tombol Simpan file.");
  return false;
}
var shareDeniedCount=0;
/* Simpan satu blob lewat lembar bagikan (Web Share API).
   Mengembalikan Promise berisi hasil: "shared" | "cancelled" |
   "retry" (aktivasi klik kedaluwarsa, ketuk sekali lagi) |
   "failed". Dipakai tombol cadangan "Simpan / Bagikan" di luar
   bingkai dan tombol utama di dalam bingkai. */
function shareBlob(blob,name,el){
  var file=fileForShare(blob,name);
  if(canShareThisFile(file)){
    if(el){
      if(!el.dataset.saveOriginal)el.dataset.saveOriginal=el.innerHTML;
      el.textContent="Membuka simpan…";
    }
    var attempt;
    try{attempt=navigator.share({files:[file],title:name});}
    catch(e){attempt=Promise.reject(e);}
    return Promise.resolve(attempt).then(function(){
      shareDeniedCount=0;
      flashButton(el,"Selesai ✓");
      toast("Berhasil dibagikan. Cek tujuan simpan yang kamu pilih tadi.");
      return "shared";
    }).catch(function(err){
      restoreButton(el);
      if(err&&err.name==="AbortError"){
        toast("Dibatalkan, file belum tersimpan.");
        return "cancelled";
      }
      if(err&&err.name==="NotAllowedError"){
        shareDeniedCount++;
        if(shareDeniedCount<2){
          toast("Ketuk tombolnya sekali lagi untuk menyimpan.");
          return "retry";
        }
        toast("Simpan lewat lembar bagikan diblokir di sini. Ketuk Buka file, lalu simpan manual dari tab baru.");
        return "failed";
      }
      toast("Lembar simpan tidak bisa dibuka. Coba tombol Buka file.");
      return "failed";
    });
  }
  toast("Simpan / Bagikan tidak didukung untuk file ini di browser ini. Coba tombol Buka file.");
  return Promise.resolve("failed");
}
/* Simpan satu blob lewat jalur utama konteks ini: di dalam
   bingkai lembar bagikan, di luar bingkai anchor unduh. */
function saveBlob(blob,name,el,url){
  if(IN_FRAME&&canShareThisFile(fileForShare(blob,name))){
    return shareBlob(blob,name,el);
  }
  anchorDownload(blob,name,url);
  anchorFeedback(el,false);
  return Promise.resolve("download");
}
/* ZIP dibuat sekali lalu di-cache: membuat ZIP itu async dan bisa
   menghabiskan aktivasi klik yang dibutuhkan navigator.share,
   jadi ketukan berikutnya memakai blob siap pakai secara sinkron. */
var zipCache={key:null,blob:null,url:null};
var zipBtnBusy=false;
var zipPreparingKey=null;
function zipKeyOf(done){
  return done.map(function(i){
    return i.id+":"+i.resultBlob.size+":"+resultName(i);
  }).join("|");
}
function zipReadyFor(done){
  return !!(done.length&&zipCache.blob&&zipCache.key===zipKeyOf(done));
}
function zipDefaultLabel(done){
  var share=IN_FRAME&&shareSupported();
  if(zipReadyFor(done))return share?"Simpan ZIP":"Unduh ZIP";
  return share?"Simpan semua (ZIP)":"Unduh semua (ZIP)";
}
function zipCanShare(done){
  if(!zipReadyFor(done))return false;
  if(zipCache._shareCheckedFor!==zipCache.blob){
    zipCache._shareCheckedFor=zipCache.blob;
    zipCache._canShare=canShareThisFile(fileForShare(zipCache.blob,ZIP_RESULT_NAME));
  }
  return zipCache._canShare;
}
/* Samakan tombol ZIP dengan keadaan cache: bila ZIP sudah siap,
   tombolnya anchor unduh asli (href blob + download) yang diklik
   pengguna, URL-nya ditahan sampai ZIP diganti/dibersihkan.
   ZIP disiapkan di latar belakang setelah hasil tampil (batas
   total 100 MB supaya memori HP tidak terbebani salinan arsip);
   di atas itu ketukan pertama yang menyiapkannya. */
function syncZipButtons(done){
  var zipBtn=$("zipBtn"),shareBtn=$("zipShareBtn"),openBtn=$("openZipBtn");
  if(!zipBtn)return;
  var has=done.length>=1,ready=has&&zipReadyFor(done);
  zipBtn.hidden=!has;
  openBtn.hidden=!has;
  if(ready){
    zipBtn.href=zipCache.url;
    zipBtn.setAttribute("download",ZIP_RESULT_NAME);
  }else{
    zipBtn.removeAttribute("href");
    zipBtn.removeAttribute("download");
  }
  if(!zipBtnBusy)zipBtn.textContent=zipDefaultLabel(done);
  shareBtn.hidden=!(ready&&!IN_FRAME&&zipCanShare(done));
  if(has&&!ready&&!zipPreparingKey){
    var total=done.reduce(function(t,i){return t+i.resultBlob.size;},0);
    if(total<=100*1024*1024){
      zipPreparingKey=zipKeyOf(done);
      prepareZip(done).then(function(){
        zipPreparingKey=null;
        syncZipButtons(state.items.filter(function(i){return i.status==="done";}));
      }).catch(function(){zipPreparingKey=null;});
    }
  }
}
function prepareZip(done){
  var key=zipKeyOf(done);
  if(zipCache.blob&&zipCache.key===key)return Promise.resolve(zipCache.blob);
  return loadLib("jszip").then(function(){
    var zip=new JSZip(),used={};
    done.forEach(function(item){
      var name=resultName(item),n=2,final=name;
      while(used[final]){
        final=baseOf(name)+"-"+n+"."+item.resultExt;n++;
      }
      used[final]=true;
      zip.file(final,item.resultBlob);
    });
    return zip.generateAsync({type:"blob",mimeType:"application/zip",compression:"STORE"});
  }).then(function(blob){
    /* URL ZIP lama baru dicabut sekarang, saat ZIP penggantinya
       sudah jadi; URL yang sedang dipakai anchor tidak pernah
       dicabut di tengah jalan. */
    if(zipCache.url)URL.revokeObjectURL(zipCache.url);
    zipCache={key:key,blob:blob,url:URL.createObjectURL(blob)};
    return blob;
  });
}
function sleep(ms){return new Promise(function(r){setTimeout(r,ms);});}

/* ================= batas & pembatalan =================
   Pagar supaya satu file raksasa / PDF ribuan halaman / arsip Office
   jebakan tidak membuat tab hang. Batasnya longgar untuk pemakaian
   wajar, dan alasannya diberitahukan apa adanya. */
var LIMITS={
  fileBytes:200*1024*1024, batchFiles:20, pdfPages:500,
  zipEntries:3000, zipUncompressed:600*1024*1024, zipMedia:500,
  imagePixels:60*1000*1000, canvasPixels:16*1000*1000
};
var activeRun=null; /* {id, cancelled, pdfTask, renderTask} */
function cancelledError(){var e=new Error("Dibatalkan.");e.cancelled=true;return e;}
function checkCancel(){
  if(activeRun&&activeRun.cancelled)throw cancelledError();
}

/* ================= pustaka lokal =================
   Pustaka kompres disertakan di dalam web ini (folder assets), bukan
   dimuat dari CDN, jadi tidak ada pihak ketiga yang bisa menyusupi
   kode yang menyentuh file pengguna. Dimuat malas, hanya saat perlu. */
var LIB_SRC={pdfLib:"assets/pdf-lib.min.js",pdfjs:"assets/pdf.min.js",jszip:"assets/jszip.min.js"};
var LIB_GLOBAL={pdfLib:"PDFLib",pdfjs:"pdfjsLib",jszip:"JSZip"};
var libPromises={};
function loadLib(key){
  if(window[LIB_GLOBAL[key]])return Promise.resolve();
  if(!libPromises[key]){
    libPromises[key]=new Promise(function(resolve,reject){
      var sc=document.createElement("script");
      sc.src=LIB_SRC[key];
      sc.onload=function(){resolve();};
      sc.onerror=function(){
        delete libPromises[key];
        reject(new Error("Pustaka kompres gagal dimuat."));
      };
      document.head.appendChild(sc);
    });
  }
  return libPromises[key];
}
function ensureLibsFor(kind,mode){
  if(kind==="gambar")return Promise.resolve();
  if(kind==="pdf"){
    /* Kompres PDF cukup pdf-lib dulu (jalur gambar tertanam).
       pdf.js yang besar hanya dimuat untuk pratinjau atau
       fallback rasterisasi, bukan di muka. */
    var jobs=[loadLib("pdfLib")];
    if(mode==="preview")jobs.push(loadLib("pdfjs"));
    return Promise.all(jobs).then(function(){
      if(window.pdfjsLib){
        pdfjsLib.GlobalWorkerOptions.workerSrc="assets/pdf.worker.min.js";
      }
    });
  }
  return loadLib("jszip");
}
/* Buka PDF dengan eval dimatikan: menutup celah eksekusi JavaScript
   dari PDF berbahaya (CVE-2024-4367) pada pdf.js versi klasik ini. */
function openPdf(bytes){
  var task=pdfjsLib.getDocument({
    data:bytes, isEvalSupported:false, enableXfa:false
  });
  if(activeRun)activeRun.pdfTask=task;
  return task.promise;
}

/* ================= bersihkan metadata gambar =================
   Buang EXIF (termasuk lokasi GPS), XMP, dan komentar tanpa mengubah
   data piksel sama sekali, jadi tetap lossless. */
function stripImageMetadata(blob,ext){
  return blob.arrayBuffer().then(function(buf){
    var b=new Uint8Array(buf),out=null;
    try{
      if((ext==="jpg"||ext==="jpeg")&&b.length>4&&b[0]===0xFF&&b[1]===0xD8){
        var parts=[b.subarray(0,2)],i=2;
        while(i+4<=b.length){
          if(b[i]!==0xFF)break;
          var marker=b[i+1];
          if(marker===0xDA){parts.push(b.subarray(i));i=b.length;break;}
          var len=(b[i+2]<<8)+b[i+3];
          if(len<2||i+2+len>b.length)break;
          /* APP1 (EXIF/XMP), APP13 (IPTC), COM dibuang */
          if(marker!==0xE1&&marker!==0xED&&marker!==0xFE){
            parts.push(b.subarray(i,i+2+len));
          }
          i+=2+len;
        }
        if(i>=b.length-2)out=parts;
      }else if(ext==="png"&&b.length>8){
        var drop={eXIf:1,tEXt:1,iTXt:1,zTXt:1};
        var parts2=[b.subarray(0,8)],j=8,ok=true;
        while(j+12<=b.length){
          var clen=((b[j]<<24)|(b[j+1]<<16)|(b[j+2]<<8)|b[j+3])>>>0;
          var type=String.fromCharCode(b[j+4],b[j+5],b[j+6],b[j+7]);
          if(j+12+clen>b.length){ok=false;break;}
          if(!drop[type])parts2.push(b.subarray(j,j+12+clen));
          j+=12+clen;
          if(type==="IEND")break;
        }
        if(ok)out=parts2;
      }else if(ext==="webp"&&b.length>20){
        var chunks=[],k=12,ok2=true;
        while(k+8<=b.length){
          var ctype=String.fromCharCode(b[k],b[k+1],b[k+2],b[k+3]);
          var csize=(b[k+4]|(b[k+5]<<8)|(b[k+6]<<16)|(b[k+7]<<24))>>>0;
          var total=8+csize+(csize%2);
          if(k+total>b.length){ok2=false;break;}
          if(ctype!=="EXIF"&&ctype!=="XMP "){
            var chunk=new Uint8Array(b.subarray(k,k+total));
            if(ctype==="VP8X"&&chunk.length>8)chunk[8]&=~0x0C; /* flag EXIF/XMP */
            chunks.push(chunk);
          }
          k+=total;
        }
        if(ok2&&chunks.length){
          var body=4;chunks.forEach(function(c){body+=c.length;});
          var head=new Uint8Array(12);
          head.set(b.subarray(0,4),0);
          var riffSize=body;
          head[4]=riffSize&255;head[5]=(riffSize>>8)&255;
          head[6]=(riffSize>>16)&255;head[7]=(riffSize>>24)&255;
          head.set(b.subarray(8,12),8);
          out=[head].concat(chunks);
        }
      }
    }catch(e){out=null;}
    if(!out)return {blob:blob,stripped:false};
    var cleaned=new Blob(out,{type:blob.type});
    if(cleaned.size>=blob.size)return {blob:blob,stripped:false};
    return {blob:cleaned,stripped:true};
  }).catch(function(){return {blob:blob,stripped:false};});
}

/* ================= periksa isi file (magic bytes) =================
   Jenis file ditentukan dari isinya, bukan hanya ekstensi nama,
   supaya file yang diganti namanya tidak lolos ke mesin yang salah. */
function sniffMatches(file,kind){
  var ext=extOf(file.name);
  return file.slice(0,16).arrayBuffer().then(function(buf){
    var b=new Uint8Array(buf);
    function starts(bytes,off){
      off=off||0;
      for(var i=0;i<bytes.length;i++)if(b[off+i]!==bytes[i])return false;
      return true;
    }
    if(kind==="pdf")return starts([0x25,0x50,0x44,0x46,0x2D]);       /* %PDF- */
    if(ext==="jpg"||ext==="jpeg")return starts([0xFF,0xD8,0xFF]);
    if(ext==="png")return starts([0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A]);
    if(ext==="webp")return starts([0x52,0x49,0x46,0x46])&&starts([0x57,0x45,0x42,0x50],8);
    if(kind==="word"||kind==="ppt")return starts([0x50,0x4B,0x03,0x04]); /* ZIP */
    return false;
  }).catch(function(){return false;});
}


/* ================= pengaturan ================= */
var state={mode:"otomatis",items:[],processing:false,tool:"semua",
  targetUnit:"MB",targetBytes:null,targetLabel:"",settingsDirty:false,
  screen:"pilih",runId:0,runItemIds:[]};
var MODE_DESC={
  otomatis:"Sekali klik, ukuran menyusut tanpa mikir ribet. Ini pilihan utamanya.",
  kustom:"Cukup isi target ukuran, langsung berlaku. Kualitas dijaga seoptimal mungkin secara otomatis.",
  lossless:"Kualitas gambar asli tetap utuh & metadata dibersihkan. Penurunan ukuran biasanya lebih kecil."
};
function settings(){
  return {
    mode:state.mode,
    quality:82, /* internal: kualitas optimal otomatis, bukan kontrol pengguna */
    /* Target kustom langsung berlaku saat angka dimasukkan. */
    targetBytes:(state.mode==="kustom"&&state.targetBytes>0)?state.targetBytes:null
  };
}
function markSettingsChanged(){
  if(!state.settingsDirty&&state.items.some(function(i){return i.status==="done";})){
    state.settingsDirty=true;
    render();
  }
}
function formatTargetValue(v){
  var t=String(Math.round(v*10000)/10000);
  return t.replace(".",",");
}
function targetUnitMult(unit){
  return (unit||state.targetUnit)==="KB"?1024:1024*1024;
}
/* Target berlaku per file, jadi batasnya file terkecil yang bisa
   dikompres di antrean saat ini. */
function smallestQueueItem(){
  var best=null;
  state.items.forEach(function(i){
    if(i.kind&&i.file&&i.file.size>0&&(!best||i.file.size<best.file.size))best=i;
  });
  return best;
}
/* Batas yang ditampilkan dibulatkan ke bawah supaya angka persis
   seperti yang tertulis tidak ikut melebihi ukuran aslinya. */
function formatMaxTarget(bytes){
  if(bytes>=1024*1024){
    return formatTargetValue(Math.floor(bytes/(1024*1024)*100)/100)+" MB";
  }
  return Math.max(1,Math.floor(bytes/1024))+" KB";
}
function updateTargetUI(){
  var active=state.targetBytes>0;
  document.querySelectorAll(".quick-chip").forEach(function(c){
    var on=active&&state.targetBytes===parseFloat(c.dataset.quickMb)*1024*1024;
    c.setAttribute("aria-pressed",on?"true":"false");
  });
  $("targetStatus").hidden=!active;
  if(active){
    $("targetStatusText").textContent="Target aktif per file: maksimal "+
      state.targetLabel+" · langsung berlaku";
  }
  var smallest=smallestQueueItem();
  $("targetHint").textContent=smallest
    ? "Langsung berlaku saat diketik. Maksimal "+formatMaxTarget(smallest.file.size)+
      " — ukuran file terkecil di antrean ("+smallest.file.name+
      "). Target tidak boleh melebihi ukuran file aslinya."
    : "Langsung berlaku saat diketik, tanpa tombol tambahan. Target berlaku untuk tiap file dan tidak boleh melebihi ukuran file aslinya, misalnya 2 MB atau 500 KB.";
}
var targetPopupReturnToInput=false;
function showTargetPopup(attemptedLabel,keptLabel,returnToInput){
  var smallest=smallestQueueItem();
  if(!smallest)return;
  targetPopupReturnToInput=!!returnToInput;
  $("targetPopupBody").textContent=
    "Target "+attemptedLabel+" melebihi file terkecil di antrean, "+
    smallest.file.name+" ("+formatBytes(smallest.file.size)+
    "). Target per file maksimal "+formatMaxTarget(smallest.file.size)+
    ", jadi angka tadi tidak dipakai. "+
    (keptLabel
      ? "Target sebelumnya tetap berlaku: maksimal "+keptLabel+"."
      : "Target dikosongkan, isi angka baru yang lebih kecil dari ukuran file aslinya.");
  $("targetPopup").hidden=false;
  $("targetPopupCloseBtn").focus();
}
function closeTargetPopup(){
  if($("targetPopup").hidden)return;
  $("targetPopup").hidden=true;
  if(targetPopupReturnToInput){
    var input=$("targetInput");
    input.focus();
    try{input.select();}catch(e){}
  }
  targetPopupReturnToInput=false;
}
$("targetPopupCloseBtn").addEventListener("click",closeTargetPopup);
$("targetPopup").addEventListener("click",function(ev){
  if(ev.target===this)closeTargetPopup();
});
document.addEventListener("keydown",function(ev){
  if(ev.key==="Escape")closeTargetPopup();
});
function clearTarget(){
  state.targetBytes=null;state.targetLabel="";
}
function revertTargetInput(){
  $("targetInput").value=state.targetBytes>0
    ? String(Math.round(state.targetBytes/targetUnitMult()*10000)/10000)
    : "";
}
/* Satu-satunya jalur target masuk: ketik, tombol cepat, atau Enter.
   Angka sah langsung aktif; angka di atas file asli ditolak dengan
   pop-up dan nilai sah terakhir dipertahankan. */
function commitTargetFromInput(){
  var raw=parseFloat($("targetInput").value);
  if(!(raw>0)){
    if(state.targetBytes>0){clearTarget();markSettingsChanged();}
    updateTargetUI();
    return false;
  }
  var bytes=Math.max(1,Math.round(raw*targetUnitMult()));
  var label=formatTargetValue(raw)+" "+state.targetUnit;
  var smallest=smallestQueueItem();
  if(smallest&&bytes>smallest.file.size){
    var keptLabel=state.targetBytes>0?state.targetLabel:"";
    revertTargetInput();
    updateTargetUI();
    showTargetPopup(label,keptLabel,true);
    return false;
  }
  var changed=bytes!==state.targetBytes;
  state.targetBytes=bytes;
  state.targetLabel=label;
  updateTargetUI();
  if(changed)markSettingsChanged();
  return true;
}
/* Periksa ulang target yang sudah aktif setiap antrean berubah dan
   sebelum kompres: file yang baru masuk bisa lebih kecil dari target. */
function validateTargetAgainstQueue(returnToInput){
  updateTargetUI();
  if(!(state.targetBytes>0))return true;
  var smallest=smallestQueueItem();
  if(!smallest||state.targetBytes<=smallest.file.size)return true;
  var attemptedLabel=state.targetLabel;
  clearTarget();
  revertTargetInput();
  updateTargetUI();
  markSettingsChanged();
  showTargetPopup(attemptedLabel,"",returnToInput);
  return false;
}
$("targetInput").addEventListener("keydown",function(ev){
  if(ev.key==="Enter"){ev.preventDefault();commitTargetFromInput();}
});
$("targetInput").addEventListener("input",commitTargetFromInput);
$("targetCancelBtn").addEventListener("click",function(){
  clearTarget();
  $("targetInput").value="";
  updateTargetUI();markSettingsChanged();
  toast("Target dibatalkan.");
});
function setTargetUnitUI(unit){
  state.targetUnit=unit;
  document.querySelectorAll(".unit-toggle button").forEach(function(x){
    x.setAttribute("aria-pressed",x.dataset.unit===unit?"true":"false");
  });
  $("targetInput").placeholder=unit==="KB"?"Target per file, mis. 500":"Target per file, mis. 2";
}
document.querySelectorAll(".quick-chip").forEach(function(c){
  c.addEventListener("click",function(){
    var prevUnit=state.targetUnit,prevValue=$("targetInput").value;
    setTargetUnitUI("MB");
    $("targetInput").value=c.dataset.quickMb;
    if(!commitTargetFromInput()){
      /* Chip ditolak: kembalikan satuan dan angka sah sebelumnya. */
      setTargetUnitUI(prevUnit);
      $("targetInput").value=prevValue;
      updateTargetUI();
    }
  });
});
document.querySelectorAll(".unit-toggle button").forEach(function(b){
  b.addEventListener("click",function(){
    var unit=b.dataset.unit;
    if(unit===state.targetUnit)return;
    var raw=parseFloat($("targetInput").value);
    setTargetUnitUI(unit);
    if(state.targetBytes>0){
      /* Byte target tidak berubah, hanya cara menuliskannya. */
      var shown=state.targetBytes/targetUnitMult(unit);
      $("targetInput").value=String(Math.round(shown*10000)/10000);
      state.targetLabel=formatTargetValue(shown)+" "+unit;
    }else if(raw>0){
      var converted=unit==="KB"?raw*1024:raw/1024;
      $("targetInput").value=String(Math.round(converted*10000)/10000);
    }
    updateTargetUI();
  });
});
updateTargetUI();
function setMode(mode){
  var berubah=state.mode!==mode;
  state.mode=mode;
  document.querySelectorAll(".modes button").forEach(function(b){
    b.setAttribute("aria-pressed",b.dataset.mode===mode?"true":"false");
  });
  $("modeDesc").textContent=MODE_DESC[mode];
  document.querySelectorAll(".mode-card").forEach(function(c){
    c.setAttribute("aria-pressed",c.dataset.mode===mode?"true":"false");
  });
  $("kustomPanel").classList.toggle("show",mode==="kustom");
  if(berubah)markSettingsChanged();
  /* Target lama bisa sudah melebihi file terkecil di antrean. */
  if(mode==="kustom")validateTargetAgainstQueue(true);
  else updateTargetUI();
}
document.querySelectorAll(".modes button").forEach(function(b){
  b.addEventListener("click",function(){
    setMode(b.dataset.mode);
    if(b.dataset.mode==="kustom"){
      /* Di HP panel Kustom bisa mulai di bawah layar; gulir supaya
         kolom target langsung terlihat. */
      setTimeout(function(){
        $("kustomPanel").scrollIntoView({behavior:"smooth",block:"nearest"});
      },60);
    }
  });
});
setMode("otomatis");

/* ================= menu alat ================= */
var toolsBtn=$("toolsBtn"),toolsMenu=$("toolsMenu");
toolsBtn.addEventListener("click",function(ev){
  ev.stopPropagation();
  var open=toolsMenu.classList.toggle("open");
  toolsBtn.setAttribute("aria-expanded",open?"true":"false");
});
document.addEventListener("click",function(){
  toolsMenu.classList.remove("open");
  toolsBtn.setAttribute("aria-expanded","false");
});
document.addEventListener("keydown",function(ev){
  if(ev.key==="Escape"){toolsMenu.classList.remove("open");toolsBtn.setAttribute("aria-expanded","false");}
});
/* Pemilih file memakai input STATIS di HTML, satu per alat fokus, dengan
   accept tetap gabungan ekstensi + tipe MIME dan tidak pernah diubah JS.
   Itu pola standar website yang pemilih filenya terfilter di Android.
   Di sini JS hanya memilih input mana yang diklik sesuai mode fokus.
   Pengaman kedua tetap di addFiles: file di luar jenis fokus yang tetap
   terpilih ditolak otomatis dan tidak pernah diproses. */
var FILE_INPUT={
  semua:"fileInputSemua",word:"fileInputWord",ppt:"fileInputPpt",
  pdf:"fileInputPdf",gambar:"fileInputGambar"
};
var TOOL_LABEL={word:"Kompres Word",ppt:"Kompres PPT",pdf:"Kompres PDF",gambar:"Kompres Gambar",semua:"Semua format"};
var TOOL_FORMAT={word:".docx",ppt:".pptx",pdf:".pdf",gambar:"JPG, PNG, WebP"};
function setTool(tool){
  state.tool=tool;
  /* Hanya svg karakter; overlay panah/kepulan di .file-icons bukan
     karakter dan tidak boleh ikut teredupkan filter alat. */
  document.querySelectorAll(".file-icons .char svg").forEach(function(svg){
    svg.classList.toggle("dim",tool!=="semua"&&svg.getAttribute("data-kind")!==tool);
  });
  if(tool==="semua"){
    $("toolChip").classList.remove("show");
    $("dropNote").hidden=true;
    $("dropNote").textContent="";
  }else{
    $("toolChipText").textContent="Alat: "+TOOL_LABEL[tool];
    $("toolChip").classList.add("show");
    $("dropNote").hidden=false;
    $("dropNote").textContent="Hanya "+TOOL_FORMAT[tool];
    toast(TOOL_LABEL[tool]);
  }
}
toolsMenu.querySelectorAll("button[data-tool]").forEach(function(b){
  b.addEventListener("click",function(){setTool(b.dataset.tool);});
});
$("toolChipReset").addEventListener("click",function(){setTool("semua");});

/* ================= mesin gambar =================
   Optimasi menyeluruh, tetap 100% client-side:
   - Encode berat jalan di Web Worker (OffscreenCanvas) supaya UI
     tidak membeku; bila worker tidak tersedia/diblokir, otomatis
     jatuh ke jalur utama dengan algoritma yang sama.
   - Mode Kustom tidak lagi pencarian biner 8 langkah per resolusi.
     Kualitas awal diperkirakan dari rasio target/asli dan bit per
     piksel, lalu dikoreksi model log (ln ukuran ~ 5 x kualitas).
     Maksimal 4 encode, berhenti dini bila hasil 94–100% target.
     Target adalah batas maksimal, bukan angka yang harus persis.
   - Bitmap didekode sekali per pekerjaan dan dipakai ulang untuk
     semua percobaan; kandidat terbaik di bawah target disimpan. */
var DEVICE_CORES=navigator.hardwareConcurrency||4;
var DEVICE_MEM=navigator.deviceMemory||0; /* GB, hanya Chromium */
function workerPoolSize(){
  if(DEVICE_MEM&&DEVICE_MEM<=2)return 1;
  if(DEVICE_CORES>=8)return 3;
  if(DEVICE_CORES>=4)return 2;
  return 1;
}
/* Perkiraan kualitas awal dari rasio ukuran dan kepadatan bit asli.
   Dua sinyal dipakai lalu diambil yang lebih hati-hati, supaya
   encode pertama cenderung sedikit di bawah target. */
function estimateQuality(origSize,target,pixels){
  var ratio=Math.max(0.02,Math.min(1,target/Math.max(1,origSize)));
  var byRatio=0.96*Math.pow(ratio,0.58);
  var targetBpp=pixels>0?target/pixels:0.15;
  var byBpp=0.5+0.28*(Math.log(Math.max(0.01,targetBpp)/0.08)/Math.LN2);
  var q=Math.min(byRatio,byBpp+0.08);
  return Math.max(0.34,Math.min(0.92,q));
}
/* Pencarian adaptif. encodeFn(q,maxDim) -> Promise<{blob,width,height}>.
   Mengembalikan kandidat terbesar yang masih <= target, atau yang
   terkecil bila target memang tidak tercapai. */
function adaptiveEncode(encodeFn,origSize,target,outType,maxDimCap,origMax,pixels){
  var attempts=0,bestFit=null,smallest=null;
  var lo=null,hi=null,loSize=0,hiSize=0; /* lo muat, hi kelebihan */
  var q=estimateQuality(origSize,target,pixels);
  var maxDim=maxDimCap;
  function step(){
    if(attempts>=4)return Promise.resolve(bestFit||smallest);
    attempts++;
    return encodeFn(outType==="image/png"?null:q,maxDim).then(function(out){
      out.attempts=attempts;
      if(!smallest||out.blob.size<smallest.blob.size)smallest=out;
      if(out.blob.size<=target&&(!bestFit||out.blob.size>bestFit.blob.size))bestFit=out;
      if(out.blob.size<=target&&out.blob.size>=target*0.94)return out; /* cukup dekat */
      if(attempts>=4)return bestFit||smallest;
      if(outType==="image/png"){
        if(out.blob.size<=target)return out;
        var pngScale=Math.sqrt(target/out.blob.size)*0.97;
        var pngNext=Math.max(160,Math.floor(maxDim*pngScale));
        if(pngNext>=maxDim)return smallest;
        maxDim=pngNext;
        return step();
      }
      var qNext;
      if(out.blob.size>target){
        hi=q;hiSize=out.blob.size;
        qNext=q+Math.log(target*0.97/out.blob.size)/5;
        if(qNext<0.36){
          /* Kualitas sudah mentok: turunkan resolusi secukupnya,
             lalu naikkan kualitas lagi supaya tetap enak dilihat. */
          var scale=Math.sqrt(target/out.blob.size)*0.98;
          var nextDim=Math.max(320,Math.floor(maxDim*scale));
          if(nextDim>=maxDim||maxDim<=320)return bestFit||smallest;
          maxDim=nextDim;q=0.66;lo=null;hi=null;loSize=0;hiSize=0;
          return step();
        }
      }else{
        lo=q;loSize=out.blob.size;
        if(q>=0.92)return out;
        qNext=q+Math.log(target*0.97/out.blob.size)/5;
      }
      if(lo!=null&&hi!=null&&hiSize>loSize){
        if(hi-lo<0.02)return bestFit||smallest;
        /* Sekan dari dua observasi nyata: jauh lebih tepat
           daripada kemiringan model tetap. */
        qNext=lo+(Math.log(target*0.97)-Math.log(loSize))*
          (hi-lo)/(Math.log(hiSize)-Math.log(loSize));
        qNext=Math.max(lo+(hi-lo)*0.12,Math.min(hi-(hi-lo)*0.12,qNext));
      }
      qNext=Math.max(0.3,Math.min(0.93,qNext));
      if(Math.abs(qNext-q)<0.015)return bestFit||smallest;
      q=qNext;
      return step();
    });
  }
  return step();
}
/* Rencana encode: target (adaptif), fixed (sekali), auto (sekali +
   koreksi model bila belum lebih kecil dari asli). */
function runEncodePlan(encodeFn,plan,origSize,outType,origMax,pixels){
  if(plan.kind==="target"){
    return adaptiveEncode(encodeFn,origSize,plan.target,outType,
      plan.maxDim||origMax,origMax,pixels);
  }
  if(plan.kind==="fixed"){
    return encodeFn(outType==="image/png"?null:plan.q,plan.maxDim||origMax)
      .then(function(out){out.attempts=1;return out;});
  }
  var q=plan.q,maxDim=plan.maxDim||origMax,attempts=0,smallest=null;
  function attempt(){
    attempts++;
    return encodeFn(outType==="image/png"?null:q,maxDim).then(function(out){
      out.attempts=attempts;
      if(!smallest||out.blob.size<smallest.blob.size)smallest=out;
      if(out.blob.size<origSize||attempts>=3)return smallest;
      /* Koreksi langsung dari hasil nyata, bukan turun bertahap buta. */
      q=Math.max(0.3,Math.min(0.72,q+Math.log(origSize*0.8/out.blob.size)/5));
      maxDim=Math.max(480,Math.round(maxDim*0.85));
      return attempt();
    });
  }
  return attempt();
}
function loadBitmap(blob){
  if(window.createImageBitmap){
    return createImageBitmap(blob).catch(function(){return loadViaImg(blob);});
  }
  return loadViaImg(blob);
}
function loadViaImg(blob){
  return new Promise(function(resolve,reject){
    var url=URL.createObjectURL(blob),img=new Image();
    img.onload=function(){URL.revokeObjectURL(url);resolve(img);};
    img.onerror=function(){URL.revokeObjectURL(url);reject(new Error("Gambar tidak terbaca."));};
    img.src=url;
  });
}
function drawCanvas(bmp,maxDim,whiteBg){
  var w=bmp.width,h=bmp.height;
  var scale=Math.min(1,maxDim/Math.max(w,h));
  var cw=Math.max(1,Math.round(w*scale)),ch=Math.max(1,Math.round(h*scale));
  var c=document.createElement("canvas");c.width=cw;c.height=ch;
  var ctx=c.getContext("2d");
  if(whiteBg){ctx.fillStyle="#ffffff";ctx.fillRect(0,0,cw,ch);}
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";
  ctx.drawImage(bmp,0,0,cw,ch);
  return c;
}
function canvasBlob(canvas,type,q){
  return new Promise(function(resolve,reject){
    canvas.toBlob(function(b){
      if(b)resolve(b);else reject(new Error("Gagal membuat gambar hasil."));
    },type,q);
  });
}
function hasAlpha(bmp){
  try{
    var c=drawCanvas(bmp,64,false);
    var d=c.getContext("2d").getImageData(0,0,c.width,c.height).data;
    c.width=0;c.height=0;
    for(var i=3;i<d.length;i+=4){if(d[i]<250)return true;}
  }catch(e){}
  return false;
}
function decideOutType(ext,opts,alpha){
  if(opts.outType)return opts.outType;
  var isJpg=(ext==="jpg"||ext==="jpeg");
  if(opts.keepFormat){
    if(isJpg)return "image/jpeg";
    if(ext==="webp")return "image/webp";
    if(ext==="png"&&opts.allowJpegConvert&&!alpha)return "image/jpeg";
    return "image/png";
  }
  return isJpg?"image/jpeg":"image/webp";
}
function extForType(type){
  return type==="image/jpeg"?"jpg":type==="image/webp"?"webp":"png";
}
/* Jalur utama (fallback): decode sekali, encode sesuai rencana. */
function imageJobMain(blob,ext,opts){
  return loadBitmap(blob).then(function(bmp){
    var pixels=bmp.width*bmp.height;
    if(pixels>LIMITS.imagePixels){
      if(bmp.close)bmp.close();
      throw new Error("Gambar terlalu besar (di atas 60 megapiksel).");
    }
    var alpha=(ext==="png"||ext==="webp")?hasAlpha(bmp):false;
    var outType=decideOutType(ext,opts,alpha);
    var origMax=Math.max(bmp.width,bmp.height);
    var whiteBg=(outType==="image/jpeg");
    function encodeFn(q,maxDim){
      checkCancel();
      var c=drawCanvas(bmp,maxDim,whiteBg);
      var w=c.width,h=c.height;
      return canvasBlob(c,outType,outType==="image/png"?undefined:q)
        .then(function(out){c.width=0;c.height=0;return {blob:out,width:w,height:h};});
    }
    return runEncodePlan(encodeFn,opts.plan,blob.size,outType,origMax,pixels)
      .then(function(out){
        if(bmp.close)bmp.close();
        return {blob:out.blob,ext:extForType(outType),width:out.width,
          height:out.height,attempts:out.attempts||1,alpha:alpha};
      },function(err){
        if(bmp.close)bmp.close();
        throw err;
      });
  });
}
/* ---- Web Worker encode gambar ----
   Kode worker disertakan sebagai string dari file ini sendiri
   (Blob URL), bukan dari server mana pun. Algoritma adaptif di
   dalamnya salinan estimateQuality/adaptiveEncode/runEncodePlan
   di atas; ubah keduanya bersama-sama. */
var IMAGE_WORKER_SRC=[
"function estimateQuality(origSize,target,pixels){",
" var ratio=Math.max(0.02,Math.min(1,target/Math.max(1,origSize)));",
" var byRatio=0.96*Math.pow(ratio,0.58);",
" var targetBpp=pixels>0?target/pixels:0.15;",
" var byBpp=0.5+0.28*(Math.log(Math.max(0.01,targetBpp)/0.08)/Math.LN2);",
" return Math.max(0.34,Math.min(0.92,Math.min(byRatio,byBpp+0.08)));",
"}",
"function adaptiveEncode(encodeFn,origSize,target,outType,maxDimCap){",
" var attempts=0,bestFit=null,smallest=null,lo=null,hi=null,loSize=0,hiSize=0;",
" var q=estimateQuality(origSize,target,encodeFn.pixels);",
" var maxDim=maxDimCap;",
" function step(){",
"  if(attempts>=4)return Promise.resolve(bestFit||smallest);",
"  attempts++;",
"  return encodeFn(outType==='image/png'?null:q,maxDim).then(function(out){",
"   out.attempts=attempts;",
"   if(!smallest||out.blob.size<smallest.blob.size)smallest=out;",
"   if(out.blob.size<=target&&(!bestFit||out.blob.size>bestFit.blob.size))bestFit=out;",
"   if(out.blob.size<=target&&out.blob.size>=target*0.94)return out;",
"   if(attempts>=4)return bestFit||smallest;",
"   if(outType==='image/png'){",
"    if(out.blob.size<=target)return out;",
"    var pngNext=Math.max(160,Math.floor(maxDim*Math.sqrt(target/out.blob.size)*0.97));",
"    if(pngNext>=maxDim)return smallest;",
"    maxDim=pngNext;return step();",
"   }",
"   var qNext;",
"   if(out.blob.size>target){",
"    hi=q;hiSize=out.blob.size;qNext=q+Math.log(target*0.97/out.blob.size)/5;",
"    if(qNext<0.36){",
"     var nextDim=Math.max(320,Math.floor(maxDim*Math.sqrt(target/out.blob.size)*0.98));",
"     if(nextDim>=maxDim||maxDim<=320)return bestFit||smallest;",
"     maxDim=nextDim;q=0.66;lo=null;hi=null;loSize=0;hiSize=0;return step();",
"    }",
"   }else{",
"    lo=q;loSize=out.blob.size;if(q>=0.92)return out;",
"    qNext=q+Math.log(target*0.97/out.blob.size)/5;",
"   }",
"   if(lo!=null&&hi!=null&&hiSize>loSize){",
"    if(hi-lo<0.02)return bestFit||smallest;",
"    qNext=lo+(Math.log(target*0.97)-Math.log(loSize))*(hi-lo)/(Math.log(hiSize)-Math.log(loSize));",
"    qNext=Math.max(lo+(hi-lo)*0.12,Math.min(hi-(hi-lo)*0.12,qNext));",
"   }",
"   qNext=Math.max(0.3,Math.min(0.93,qNext));",
"   if(Math.abs(qNext-q)<0.015)return bestFit||smallest;",
"   q=qNext;return step();",
"  });",
" }",
" return step();",
"}",
"function runEncodePlan(encodeFn,plan,origSize,outType,origMax){",
" if(plan.kind==='target')return adaptiveEncode(encodeFn,origSize,plan.target,outType,plan.maxDim||origMax);",
" if(plan.kind==='fixed')return encodeFn(outType==='image/png'?null:plan.q,plan.maxDim||origMax).then(function(out){out.attempts=1;return out;});",
" var q=plan.q,maxDim=plan.maxDim||origMax,attempts=0,smallest=null;",
" function attempt(){",
"  attempts++;",
"  return encodeFn(outType==='image/png'?null:q,maxDim).then(function(out){",
"   out.attempts=attempts;",
"   if(!smallest||out.blob.size<smallest.blob.size)smallest=out;",
"   if(out.blob.size<origSize||attempts>=3)return smallest;",
"   q=Math.max(0.3,Math.min(0.72,q+Math.log(origSize*0.8/out.blob.size)/5));",
"   maxDim=Math.max(480,Math.round(maxDim*0.85));",
"   return attempt();",
"  });",
" }",
" return attempt();",
"}",
"function checkAlpha(bmp){",
" try{",
"  var scale=Math.min(1,64/Math.max(bmp.width,bmp.height));",
"  var w=Math.max(1,Math.round(bmp.width*scale)),h=Math.max(1,Math.round(bmp.height*scale));",
"  var c=new OffscreenCanvas(w,h),ctx=c.getContext('2d');",
"  ctx.drawImage(bmp,0,0,w,h);",
"  var d=ctx.getImageData(0,0,w,h).data;",
"  c.width=0;c.height=0;",
"  for(var i=3;i<d.length;i+=4){if(d[i]<250)return true;}",
" }catch(e){}",
" return false;",
"}",
"self.onmessage=function(ev){",
" var job=ev.data;",
" createImageBitmap(job.blob).then(function(bmp){",
"  var pixels=bmp.width*bmp.height;",
"  if(pixels>job.maxPixels){bmp.close();throw new Error('Gambar terlalu besar (di atas 60 megapiksel).');}",
"  var alpha=(job.ext==='png'||job.ext==='webp')?checkAlpha(bmp):false;",
"  var outType=job.outType;",
"  if(!outType){",
"   var isJpg=(job.ext==='jpg'||job.ext==='jpeg');",
"   if(job.keepFormat){",
"    outType=isJpg?'image/jpeg':job.ext==='webp'?'image/webp':",
"      (job.ext==='png'&&job.allowJpegConvert&&!alpha)?'image/jpeg':'image/png';",
"   }else outType=isJpg?'image/jpeg':'image/webp';",
"  }",
"  var origMax=Math.max(bmp.width,bmp.height);",
"  var whiteBg=(outType==='image/jpeg');",
"  function encodeFn(q,maxDim){",
"   var scale=Math.min(1,maxDim/origMax);",
"   var w=Math.max(1,Math.round(bmp.width*scale)),h=Math.max(1,Math.round(bmp.height*scale));",
"   var c=new OffscreenCanvas(w,h),ctx=c.getContext('2d');",
"   if(whiteBg){ctx.fillStyle='#ffffff';ctx.fillRect(0,0,w,h);}",
"   ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';",
"   ctx.drawImage(bmp,0,0,w,h);",
"   return c.convertToBlob({type:outType,quality:outType==='image/png'?undefined:q})",
"    .then(function(b){c.width=0;c.height=0;return {blob:b,width:w,height:h};});",
"  }",
"  encodeFn.pixels=pixels;",
"  return runEncodePlan(encodeFn,job.plan,job.blob.size,outType,origMax)",
"   .then(function(out){",
"    bmp.close();",
"    return out.blob.arrayBuffer().then(function(buf){",
"     self.postMessage({id:job.id,ok:true,buffer:buf,type:outType,width:out.width,",
"       height:out.height,attempts:out.attempts||1,alpha:alpha},[buf]);",
"    });",
"   },function(err){bmp.close();throw err;});",
" }).catch(function(err){",
"  self.postMessage({id:job.id,ok:false,error:(err&&err.message)||'Gagal mengompres gambar.'});",
" });",
"};"
].join("\n");
var workerPool=null,workerBroken=false,workerSeq=0,workerPending={};
var mainJobChain=Promise.resolve();
function resetImageWorkers(){
  if(workerPool){
    workerPool.forEach(function(slot){try{slot.w.terminate();}catch(e){}});
    workerPool=null;
  }
  Object.keys(workerPending).forEach(function(id){
    var p=workerPending[id];delete workerPending[id];
    p.reject(cancelledError());
  });
}
function makeWorkerPool(){
  if(workerPool||workerBroken)return workerPool;
  if(!window.Worker||!window.OffscreenCanvas||!window.createImageBitmap){
    workerBroken=true;return null;
  }
  try{
    var url=URL.createObjectURL(new Blob([IMAGE_WORKER_SRC],{type:"text/javascript"}));
    var n=workerPoolSize(),pool=[];
    for(var i=0;i<n;i++){
      (function(){
        var slot={w:new Worker(url),busy:0};
        slot.w.onmessage=function(ev){
          var msg=ev.data,p=workerPending[msg.id];
          if(!p)return;
          delete workerPending[msg.id];
          slot.busy=Math.max(0,slot.busy-1);
          if(msg.ok){
            p.resolve({blob:new Blob([msg.buffer],{type:msg.type}),
              ext:extForType(msg.type),width:msg.width,height:msg.height,
              attempts:msg.attempts,alpha:msg.alpha});
          }else{
            p.reject(new Error(msg.error||"Gagal mengompres gambar."));
          }
        };
        slot.w.onerror=function(){
          /* Worker diblokir lingkungan (mis. bingkai pratinjau):
             matikan pool, semua pekerjaan pending jatuh ke jalur
             utama secara berurutan, bukan gagal. */
          workerBroken=true;
          var pending=Object.keys(workerPending).map(function(id){
            var p=workerPending[id];delete workerPending[id];return p;
          });
          if(workerPool){
            workerPool.forEach(function(s){try{s.w.terminate();}catch(e){}});
            workerPool=null;
          }
          pending.forEach(function(p){p.fallback();});
        };
        pool.push(slot);
      })();
    }
    workerPool=pool;
  }catch(e){
    workerBroken=true;workerPool=null;
  }
  return workerPool;
}
/* Satu pekerjaan gambar: ke worker bila bisa, selain itu jalur utama.
   opts: {outType, keepFormat, allowJpegConvert, plan} */
function imageJob(blob,ext,opts){
  checkCancel();
  var pool=makeWorkerPool();
  if(!pool){
    var run=function(){checkCancel();return imageJobMain(blob,ext,opts);};
    var result=mainJobChain.then(run,run);
    mainJobChain=result.then(function(){},function(){});
    return result;
  }
  return new Promise(function(resolve,reject){
    var slot=pool[0];
    pool.forEach(function(s){if(s.busy<slot.busy)slot=s;});
    var id=++workerSeq;
    workerPending[id]={resolve:resolve,reject:reject,fallback:function(){
      var run=function(){return imageJobMain(blob,ext,opts);};
      var r=mainJobChain.then(run,run);
      mainJobChain=r.then(function(){},function(){});
      r.then(resolve,reject);
    }};
    slot.busy++;
    try{
      slot.w.postMessage({id:id,blob:blob,ext:ext,outType:opts.outType||null,
        keepFormat:!!opts.keepFormat,allowJpegConvert:!!opts.allowJpegConvert,
        plan:opts.plan,maxPixels:LIMITS.imagePixels});
    }catch(e){
      delete workerPending[id];
      slot.busy=Math.max(0,slot.busy-1);
      imageJobMain(blob,ext,opts).then(resolve,reject);
    }
  });
}
/* Dimensi gambar dari header saja, tanpa decode: untuk memilah
   gambar Office mana yang layak dikompres. */
function imageDims(bytes,ext){
  try{
    if(ext==="png"&&bytes.length>24){
      var dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
      return {width:dv.getUint32(16),height:dv.getUint32(20)};
    }
    if((ext==="jpg"||ext==="jpeg")&&bytes.length>4){
      var i=2;
      while(i+9<bytes.length){
        if(bytes[i]!==0xFF){i++;continue;}
        var marker=bytes[i+1];
        if(marker===0xC0||marker===0xC1||marker===0xC2){
          return {height:(bytes[i+5]<<8)|bytes[i+6],
            width:(bytes[i+7]<<8)|bytes[i+8]};
        }
        if(marker===0xD8||marker===0x01||(marker>=0xD0&&marker<=0xD7)){i+=2;continue;}
        var len=(bytes[i+2]<<8)|bytes[i+3];
        if(len<2)break;
        i+=2+len;
      }
    }
    if(ext==="webp"&&bytes.length>30){
      var tag=String.fromCharCode(bytes[12],bytes[13],bytes[14],bytes[15]);
      if(tag==="VP8X"){
        return {width:1+(bytes[24]|(bytes[25]<<8)|(bytes[26]<<16)),
          height:1+(bytes[27]|(bytes[28]<<8)|(bytes[29]<<16))};
      }
      if(tag==="VP8 "){
        return {width:(bytes[26]|(bytes[27]<<8))&0x3FFF,
          height:(bytes[28]|(bytes[29]<<8))&0x3FFF};
      }
      if(tag==="VP8L"){
        var b0=bytes[21],b1=bytes[22],b2=bytes[23],b3=bytes[24];
        return {width:1+(((b1&0x3F)<<8)|b0),
          height:1+(((b3&0x0F)<<10)|((b2&0xFF)<<2)|((b1&0xC0)>>6))};
      }
    }
  }catch(e){}
  return null;
}
/* Sidik jari murah untuk mengenali gambar duplikat: ukuran + contoh
   byte di awal, tengah, dan akhir. */
function sampleHash(bytes){
  var h=2166136261>>>0;
  function mix(start,count){
    for(var i=0;i<count&&start+i<bytes.length;i++){
      h^=bytes[start+i];h=Math.imul(h,16777619)>>>0;
    }
  }
  mix(0,8192);
  mix(Math.max(0,(bytes.length>>1)-4096),8192);
  mix(Math.max(0,bytes.length-8192),8192);
  return bytes.length+":"+(h>>>0).toString(36);
}
/* Jalankan fn atas item dengan konkurensi terbatas, urutan hasil
   dipertahankan. Dipakai Office & gambar tertanam PDF. */
function mapLimit(items,limit,fn){
  var results=new Array(items.length),next=0,active=0;
  return new Promise(function(resolve,reject){
    var settled=false;
    function launch(){
      if(settled)return;
      if(next>=items.length&&active===0){settled=true;resolve(results);return;}
      while(active<limit&&next<items.length){
        (function(idx){
          active++;
          var p;
          try{p=fn(items[idx],idx);}catch(e){p=Promise.reject(e);}
          Promise.resolve(p).then(function(r){
            results[idx]=r;active--;launch();
          },function(err){
            if(!settled){settled=true;reject(err);}
          });
        })(next++);
      }
    }
    launch();
  });
}
/* Kompres satu gambar. opts: {keepFormat, forceQuality, maxDim,
   maxDimCap, targetBytes, allowJpegConvert} untuk gambar di dalam
   file Office / PDF. Mengembalikan {blob, ext, note, attempts}. */
function compressImage(blob,ext,set,opts){
  opts=opts||{};
  var target=opts.targetBytes!=null?opts.targetBytes:set.targetBytes;
  if(set.mode==="lossless"&&!opts.forceQuality&&!target){
    if(ext==="png"){
      return imageJob(blob,ext,{keepFormat:true,
        plan:{kind:"fixed",q:null,maxDim:100000}}).then(function(res){
        if(res.blob.size<blob.size)return {blob:res.blob,ext:"png",note:"Tanpa ubah piksel."};
        return {blob:blob,ext:ext,note:"Sudah optimal."};
      });
    }
    return stripImageMetadata(blob,ext).then(function(r){
      return {blob:r.blob,ext:ext,
        note:r.stripped?"Piksel utuh, metadata dibersihkan.":"Dipertahankan apa adanya."};
    });
  }
  if(target&&blob.size<=target&&!opts.keepFormat){
    return stripImageMetadata(blob,ext).then(function(r){
      return {blob:r.blob,ext:ext,
        note:"Sudah di bawah target."+(r.stripped?" Metadata dibersihkan.":"")};
    });
  }
  var plan;
  if(opts.forceQuality!=null){
    plan={kind:"fixed",q:opts.forceQuality,maxDim:opts.maxDim||1920};
  }else if(target){
    plan={kind:"target",target:target,
      maxDim:opts.maxDimCap||opts.maxDim||4096};
  }else if(set.mode==="otomatis"){
    plan={kind:"auto",q:0.78,maxDim:opts.maxDimCap||2560};
  }else{
    plan={kind:"auto",q:Math.min(0.97,Math.max(0.08,set.quality/100)),
      maxDim:Math.min(opts.maxDimCap||3840,set.quality>=85?3840:set.quality>=60?2560:set.quality>=35?1920:1280)};
  }
  return imageJob(blob,ext,{keepFormat:!!opts.keepFormat,
    allowJpegConvert:!!opts.allowJpegConvert,plan:plan}).then(function(res){
    if(res.blob.size>=blob.size&&!opts.keepFormat){
      return stripImageMetadata(blob,ext).then(function(r){
        return {blob:r.blob,ext:ext,attempts:res.attempts,
          note:"Sudah sekecil mungkin."+(r.stripped?" Metadata dibersihkan.":"")};
      });
    }
    var note="";
    if(target&&!opts.keepFormat){
      note=res.blob.size<=target?"Target tercapai.":"Target tak tercapai, hasil terkecil.";
    }
    if(!opts.keepFormat&&ext==="png"&&res.ext==="webp"){
      note=(note?note+" ":"")+"PNG → WebP.";
    }
    return {blob:res.blob,ext:res.ext,note:note,attempts:res.attempts};
  });
}

/* ================= mesin PDF =================
   Jalur utama BARU: kompres gambar yang tertanam di dalam PDF
   (DCTDecode/JPEG dan FlateDecode foto) langsung di tempatnya,
   tanpa menggambar ulang halaman. Teks tetap bisa diseleksi,
   hyperlink, font, vektor, dan layout tidak disentuh. Objek yatim
   dan metadata XMP/thumbnail dibersihkan, gambar duplikat digabung.
   Rasterisasi halaman hanya fallback bila gambar tertanam tidak
   cukup untuk mencapai target (mis. hasil pindaian CCITT/JBIG2
   atau PDF vektor), dan itu diberitahukan apa adanya di catatan
   hasil. Batas jujur pustaka browser: pdf-lib tidak bisa subset
   font atau mengompres ulang stream JBIG2/JPX/CCITT, jadi PDF
   yang berat di sana tetap mengandalkan fallback. */
function pdfLibsReady(){
  if(!window.PDFLib)throw new Error("Pustaka PDF gagal dimuat.");
}
function pdfName(key){return PDFLib.PDFName.of(key);}
function dictNumber(dict,key){
  var v=dict.get(pdfName(key));
  return v&&typeof v.asNumber==="function"?v.asNumber():null;
}
function dictNameValue(dict,key){
  var v=dict.get(pdfName(key));
  return v?String(v):null;
}
/* Buang objek yang tidak terjangkau dari katalog/trailer (sisa
   revisi lama, metadata yang sudah dilepas, duplikat gambar).
   pdf-lib menulis semua objek terdaftar, jadi tanpa ini byte
   yatim ikut terbawa ke hasil. */
function pdfGarbageCollect(doc){
  try{
    var seen={},stack=[doc.catalog];
    var trailer=doc.context.trailerInfo||{};
    Object.keys(trailer).forEach(function(k){
      if(trailer[k])stack.push(trailer[k]);
    });
    var guard=0;
    while(stack.length&&guard++<2000000){
      var obj=stack.pop();
      if(!obj)continue;
      if(obj instanceof PDFLib.PDFRef){
        var key=obj.toString();
        if(seen[key])continue;
        seen[key]=true;
        var target=doc.context.lookup(obj);
        if(target)stack.push(target);
      }else if(obj instanceof PDFLib.PDFStream){
        stack.push(obj.dict);
      }else if(obj instanceof PDFLib.PDFDict){
        obj.entries().forEach(function(pair){stack.push(pair[1]);});
      }else if(obj instanceof PDFLib.PDFArray){
        obj.asArray().forEach(function(v){stack.push(v);});
      }
    }
    doc.context.enumerateIndirectObjects().forEach(function(pair){
      if(!seen[pair[0].toString()])doc.context.delete(pair[0]);
    });
  }catch(e){/* GC gagal tidak boleh menggagalkan kompres */}
}
function stripPdfMetadata(doc){
  try{
    doc.setTitle("");doc.setAuthor("");doc.setSubject("");
    doc.setKeywords([]);doc.setProducer("KecilkanFile");doc.setCreator("KecilkanFile");
  }catch(e){}
  try{
    var meta=doc.catalog.get(pdfName("Metadata"));
    if(meta){
      doc.catalog.delete(pdfName("Metadata"));
      if(meta instanceof PDFLib.PDFRef)doc.context.delete(meta);
    }
  }catch(e){}
  try{
    doc.getPages().forEach(function(page){
      try{page.node.delete(pdfName("Thumb"));}catch(e){}
    });
  }catch(e){}
}
function savePdfDoc(doc){
  pdfGarbageCollect(doc);
  return doc.save({useObjectStreams:true}).then(function(out){
    return new Blob([out],{type:"application/pdf"});
  });
}
function compressPdfLossless(bytes,origSize){
  pdfLibsReady();
  return PDFLib.PDFDocument.load(bytes).then(function(doc){
    stripPdfMetadata(doc);
    return savePdfDoc(doc);
  }).then(function(blob){
    return {blob:blob,ext:"pdf",
      note:blob.size>=origSize
        ?"Sudah optimal, metadata dibersihkan."
        :"Isi utuh persis, metadata dibersihkan."};
  }).catch(function(err){
    if(/encrypt/i.test(err&&err.message||""))throw new Error("PDF terkunci kata sandi.");
    throw err;
  });
}
/* Inventaris gambar tertanam: mana yang bisa dikompres ulang
   dengan aman, mana yang harus dibiarkan (transparansi SMask,
   masker, CCITT/JBIG2/JPX, decode terbalik, dan sebagainya). */
function analyzePdfImages(doc){
  var images=[];
  doc.context.enumerateIndirectObjects().forEach(function(pair){
    var ref=pair[0],obj=pair[1];
    if(!(obj instanceof PDFLib.PDFRawStream))return;
    var dict=obj.dict;
    if(dictNameValue(dict,"Subtype")!=="/Image")return;
    var w=dictNumber(dict,"Width"),h=dictNumber(dict,"Height");
    if(!w||!h)return;
    var contents;
    try{contents=obj.getContents();}catch(e){return;}
    var filter=dict.get(pdfName("Filter"));
    var filters=[];
    if(filter instanceof PDFLib.PDFArray){
      filters=filter.asArray().map(function(v){return String(v);});
    }else if(filter){
      filters=[String(filter)];
    }
    var cs=dict.get(pdfName("ColorSpace"));
    var csName=null;
    if(cs instanceof PDFLib.PDFArray){
      var first=cs.asArray()[0];
      csName=first?String(first):null;
    }else if(cs){
      csName=String(cs);
    }
    var bpc=dictNumber(dict,"BitsPerComponent");
    var hasSMask=!!dict.get(pdfName("SMask"));
    var hasDecode=!!dict.get(pdfName("Decode"));
    var isMask=dictNameValue(dict,"ImageMask")==="true";
    var csOk=(csName==="/DeviceRGB"||csName==="/DeviceGray"||csName==="/ICCBased");
    var compressible=false,kind=null;
    if(!hasSMask&&!hasDecode&&!isMask&&bpc===8&&csOk&&
       w*h<=LIMITS.imagePixels&&filters.length===1){
      if(filters[0]==="/DCTDecode"){compressible=true;kind="jpeg";}
      else if(filters[0]==="/FlateDecode"&&contents.length>24*1024){
        compressible=true;kind="flate";
      }
    }
    images.push({ref:ref,stream:obj,width:w,height:h,size:contents.length,
      contents:contents,compressible:compressible,kind:kind});
  });
  return images;
}
/* Ukuran tampil tiap gambar (pt) dari content stream halaman:
   matriks cm sebelum operator Do. Best-effort; gagal = pakai
   dimensi piksel apa adanya. Dipakai membatasi resolusi ke
   sekitar DPI wajar, bukan asal kecil. */
function pdfDisplayedSizes(doc){
  var map={};
  function lookupDict(v){
    if(!v)return null;
    var obj=(v instanceof PDFLib.PDFRef)?doc.context.lookup(v):v;
    return (obj instanceof PDFLib.PDFDict)?obj:null;
  }
  doc.getPages().forEach(function(page){
    try{
      var resources=lookupDict(page.node.get(pdfName("Resources")));
      if(!resources)return;
      var xobjects=lookupDict(resources.get(pdfName("XObject")));
      if(!xobjects)return;
      var nameToRef={};
      xobjects.entries().forEach(function(pair){
        if(pair[1] instanceof PDFLib.PDFRef)nameToRef[String(pair[0])]=pair[1];
      });
      var contentsRef=page.node.get(pdfName("Contents"));
      var streams=[];
      var contentsObj=(contentsRef instanceof PDFLib.PDFRef)
        ?doc.context.lookup(contentsRef):contentsRef;
      if(contentsObj instanceof PDFLib.PDFArray){
        contentsObj.asArray().forEach(function(r){
          var s=(r instanceof PDFLib.PDFRef)?doc.context.lookup(r):r;
          if(s)streams.push(s);
        });
      }else if(contentsObj){
        streams.push(contentsObj);
      }
      var text="";
      streams.forEach(function(s){
        try{
          var bytes=PDFLib.decodePDFRawStream(s).decode();
          for(var i=0;i<bytes.length;i+=8192){
            text+=String.fromCharCode.apply(null,
              Array.prototype.slice.call(bytes.subarray(i,i+8192)));
          }
          text+="\n";
        }catch(e){}
      });
      if(!text)return;
      var ctm=[1,0,0,1,0,0],stack=[];
      var re=/(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+cm|\/([^\s\/\[\]<>]+)\s+Do|(^|\s)(q|Q)(?=\s|$)/g;
      var m;
      while((m=re.exec(text))!==null){
        if(m[1]!==undefined){
          var a=parseFloat(m[1]),b=parseFloat(m[2]),c=parseFloat(m[3]),
              d=parseFloat(m[4]),e=parseFloat(m[5]),f=parseFloat(m[6]);
          ctm=[a*ctm[0]+b*ctm[2],a*ctm[1]+b*ctm[3],
               c*ctm[0]+d*ctm[2],c*ctm[1]+d*ctm[3],
               e*ctm[0]+f*ctm[2]+ctm[4],e*ctm[1]+f*ctm[3]+ctm[5]];
        }else if(m[7]!==undefined){
          var ref=nameToRef["/"+m[7]];
          if(ref){
            var wPt=Math.sqrt(ctm[0]*ctm[0]+ctm[1]*ctm[1]);
            var hPt=Math.sqrt(ctm[2]*ctm[2]+ctm[3]*ctm[3]);
            var key=ref.toString(),prev=map[key];
            if(!prev||wPt*hPt>prev.wPt*prev.hPt)map[key]={wPt:wPt,hPt:hPt};
          }
        }else if(m[9]==="q"){
          stack.push(ctm.slice());
        }else if(m[9]==="Q"){
          if(stack.length)ctm=stack.pop();
        }
      }
    }catch(e){}
  });
  return map;
}
/* Arahkan semua rujukan gambar duplikat ke satu objek kanonis,
   lalu GC membuang salinannya. */
function repointDuplicateImages(doc,dupMap){
  if(!Object.keys(dupMap).length)return;
  var visited=[];
  function walk(obj,depth){
    if(!obj||depth>24)return;
    if(obj instanceof PDFLib.PDFStream){walk(obj.dict,depth+1);return;}
    if(obj instanceof PDFLib.PDFDict){
      if(visited.indexOf(obj)>=0)return;
      visited.push(obj);
      obj.entries().forEach(function(pair){
        var v=pair[1];
        if(v instanceof PDFLib.PDFRef&&dupMap[v.toString()]){
          obj.set(pair[0],dupMap[v.toString()]);
        }else{
          walk(v,depth+1);
        }
      });
    }else if(obj instanceof PDFLib.PDFArray){
      if(visited.indexOf(obj)>=0)return;
      visited.push(obj);
      obj.asArray().forEach(function(v){walk(v,depth+1);});
    }else if(obj instanceof PDFLib.PDFRef){
      walk(doc.context.lookup(obj),depth+1);
    }
  }
  doc.context.enumerateIndirectObjects().forEach(function(pair){
    walk(pair[1],0);
  });
  walk(doc.catalog,0);
}
/* Blob sumber satu grup gambar: JPEG apa adanya, atau piksel
   mentah FlateDecode yang diangkat jadi PNG sekali saja. */
function pdfGroupBlob(group){
  if(group.blobPromise)return group.blobPromise;
  if(group.kind==="jpeg"){
    group.blobPromise=Promise.resolve(
      new Blob([group.contents],{type:"image/jpeg"}));
  }else{
    group.blobPromise=Promise.resolve().then(function(){
      var raw=PDFLib.decodePDFRawStream(group.stream).decode();
      var w=group.width,h=group.height;
      var channels=Math.round(raw.length/(w*h));
      if(channels!==1&&channels!==3&&channels!==4){
        throw new Error("Format gambar tertanam tidak dikenal.");
      }
      var canvas=document.createElement("canvas");
      canvas.width=w;canvas.height=h;
      var ctx=canvas.getContext("2d");
      var img=ctx.createImageData(w,h);
      var d=img.data;
      for(var i=0,p=0;i<w*h;i++,p+=channels){
        var o=i*4;
        if(channels===1){d[o]=d[o+1]=d[o+2]=raw[p];d[o+3]=255;}
        else{d[o]=raw[p];d[o+1]=raw[p+1];d[o+2]=raw[p+2];
          d[o+3]=channels===4?raw[p+3]:255;}
      }
      ctx.putImageData(img,0,0);
      return canvasBlob(canvas,"image/png").then(function(b){
        canvas.width=0;canvas.height=0;
        return b;
      });
    });
  }
  return group.blobPromise;
}
function replacePdfImage(doc,group,candidate){
  return candidate.blob.arrayBuffer().then(function(buf){
    var dict=doc.context.obj({});
    dict.set(pdfName("Type"),pdfName("XObject"));
    dict.set(pdfName("Subtype"),pdfName("Image"));
    dict.set(pdfName("Width"),PDFLib.PDFNumber.of(candidate.width));
    dict.set(pdfName("Height"),PDFLib.PDFNumber.of(candidate.height));
    dict.set(pdfName("ColorSpace"),pdfName("DeviceRGB"));
    dict.set(pdfName("BitsPerComponent"),PDFLib.PDFNumber.of(8));
    dict.set(pdfName("Filter"),pdfName("DCTDecode"));
    dict.set(pdfName("Length"),PDFLib.PDFNumber.of(buf.byteLength));
    var stream=PDFLib.PDFRawStream.of(dict,new Uint8Array(buf));
    doc.context.assign(group.ref,stream);
  });
}
/* Jalur gambar tertanam. Mengembalikan null bila tidak layak
   (gambar yang bisa dikompres terlalu sedikit / target di bawah
   lantai struktur), supaya pemanggil jatuh ke rasterisasi. */
function compressPdfEmbedded(bytes,fileSize,set,onProgress,onStatus){
  return PDFLib.PDFDocument.load(bytes).then(function(doc){
    if(doc.getPageCount()>LIMITS.pdfPages){
      throw new Error("PDF terlalu panjang (di atas "+LIMITS.pdfPages+" halaman).");
    }
    stripPdfMetadata(doc);
    var images=analyzePdfImages(doc);
    var totalImgBytes=images.reduce(function(t,im){return t+im.size;},0);
    var comp=images.filter(function(im){
      return im.compressible&&im.size>=16*1024;
    });
    var storedCompBytes=comp.reduce(function(t,im){return t+im.size;},0);
    if(!comp.length||storedCompBytes<fileSize*0.18)return null;
    /* Kelompokkan duplikat: encode sekali, simpan sekali. */
    var displayed=pdfDisplayedSizes(doc);
    var groups=[],byHash={},dupMap={};
    comp.forEach(function(im){
      var key=im.kind+":"+sampleHash(im.contents);
      var g=byHash[key];
      if(g){
        dupMap[im.ref.toString()]=g.ref;
        g.members++;
        return;
      }
      var disp=displayed[im.ref.toString()];
      g={ref:im.ref,stream:im.stream,kind:im.kind,width:im.width,
        height:im.height,size:im.size,contents:im.contents,members:1,
        dispPt:disp?Math.max(disp.wPt,disp.hPt):0,blobPromise:null,
        candidate:null};
      byHash[key]=g;groups.push(g);
    });
    var uniqueBytes=groups.reduce(function(t,g){return t+g.size;},0);
    var fixedBytes=Math.max(0,fileSize-storedCompBytes);
    var goalBytes,imgBudget;
    if(set.targetBytes){
      goalBytes=set.targetBytes;
      imgBudget=goalBytes-fixedBytes*0.995;
      if(imgBudget<uniqueBytes*0.05)return null; /* di bawah lantai struktur */
    }else{
      if(storedCompBytes<fileSize*0.3)return null;
      imgBudget=uniqueBytes*0.42;
      goalBytes=fixedBytes+imgBudget;
      if(goalBytes>fileSize*0.84)return null; /* hematnya tidak berarti */
    }
    var ratio=imgBudget/uniqueBytes;
    var dpiCap=set.targetBytes
      ?(ratio>0.7?200:ratio>0.45?170:ratio>0.28?140:110)
      :160;
    groups.forEach(function(g){
      var origMax=Math.max(g.width,g.height);
      var cap=origMax;
      if(g.dispPt>0)cap=Math.min(cap,Math.max(160,Math.round(g.dispPt/72*dpiCap)));
      cap=Math.min(cap,set.targetBytes?3200:2560);
      g.maxDim=Math.max(160,cap);
    });
    var totalPixels=groups.reduce(function(t,g){return t+g.width*g.height;},0);
    var q=estimateQuality(uniqueBytes,imgBudget,totalPixels);
    if(!set.targetBytes)q=Math.min(q,0.8);
    repointDuplicateImages(doc,dupMap);
    if(onStatus)onStatus(set.targetBytes
      ?"Mengompres gambar di dalam PDF untuk target "+formatBytes(set.targetBytes)+"…"
      :"Mengompres gambar di dalam PDF…");
    function encodeGroup(g,quality){
      checkCancel();
      return pdfGroupBlob(g).then(function(blob){
        return imageJob(blob,g.kind==="jpeg"?"jpg":"png",{
          outType:"image/jpeg",
          plan:{kind:"fixed",q:quality,maxDim:g.maxDim}});
      }).then(function(res){
        /* Kandidat yang tidak lebih kecil dari aslinya tidak
           dipakai: kualitas asli dipertahankan. */
        if(res.blob.size>=g.size&&g.kind==="jpeg"){
          return {blob:null,size:g.size,width:g.width,height:g.height};
        }
        return {blob:res.blob,size:res.blob.size,
          width:res.width,height:res.height};
      }).catch(function(err){
        if(err&&err.cancelled)throw err;
        return {blob:null,size:g.size,width:g.width,height:g.height};
      });
    }
    function encodeAll(quality,reuse){
      var done=0;
      return mapLimit(groups,workerPoolSize(),function(g){
        var p=(reuse&&g.candidate&&Math.abs(g.candidateQ-quality)<0.005)
          ?Promise.resolve(g.candidate)
          :encodeGroup(g,quality);
        return p.then(function(cand){
          g.candidate=cand;g.candidateQ=quality;
          done++;
          if(onProgress)onProgress(0.05+0.85*done/groups.length);
          return cand;
        });
      });
    }
    function applyAndSave(){
      var chain=Promise.resolve();
      groups.forEach(function(g){
        if(g.candidate&&g.candidate.blob){
          chain=chain.then(function(){
            return replacePdfImage(doc,g,g.candidate);
          });
        }
      });
      return chain.then(function(){return savePdfDoc(doc);});
    }
    /* Sampling gambar terbesar untuk mengkalibrasi kualitas
       sebelum mengencode semuanya. */
    var sorted=groups.slice().sort(function(a,b){return b.size-a.size;});
    var sample=[],sampleBytes=0;
    for(var i=0;i<sorted.length&&sample.length<4;i++){
      sample.push(sorted[i]);sampleBytes+=sorted[i].size;
      if(sampleBytes>=uniqueBytes*0.35)break;
    }
    var useSample=groups.length>3&&sampleBytes<uniqueBytes*0.9;
    var start=useSample
      ?mapLimit(sample,workerPoolSize(),function(g){
          return encodeGroup(g,q).then(function(cand){
            g.candidate=cand;g.candidateQ=q;return cand;
          });
        }).then(function(cands){
          var sampleOut=cands.reduce(function(t,c){return t+c.size;},0);
          var estImg=sampleBytes>0?sampleOut/sampleBytes*uniqueBytes:uniqueBytes;
          if(estImg>0&&Math.abs(estImg-imgBudget)/imgBudget>0.07){
            var q2=Math.max(0.3,Math.min(0.92,
              q+Math.log(imgBudget*0.97/estImg)/5));
            if(Math.abs(q2-q)>=0.02)q=q2;
          }
        })
      :Promise.resolve();
    return start.then(function(){
      return encodeAll(q,true);
    }).then(function(){
      return applyAndSave();
    }).then(function(blob){
      var attempts=1,best=blob;
      function maybeRetry(current){
        var over=set.targetBytes?current.size>set.targetBytes
          :current.size>goalBytes*1.18;
        var farUnder=(set.targetBytes
          ?current.size<set.targetBytes*0.82
          :current.size<goalBytes*0.72)&&q<0.9;
        if((!over&&!farUnder)||attempts>=2){
          return Promise.resolve(current);
        }
        attempts++;
        var actualImg=Math.max(1,current.size-fixedBytes);
        var qNext=Math.max(0.28,Math.min(0.93,
          q+Math.log(imgBudget*0.97/actualImg)/5-(over?0.01:0)));
        if(Math.abs(qNext-q)<0.02)return Promise.resolve(current);
        q=qNext;
        if(onStatus)onStatus(over?"Menyesuaikan kualitas…":"Menaikkan kualitas…");
        return encodeAll(q,false).then(applyAndSave).then(function(next){
          if(set.targetBytes){
            var curFit=current.size<=set.targetBytes;
            var nextFit=next.size<=set.targetBytes;
            if(nextFit&&(!curFit||next.size>current.size))best=next;
            else if(!nextFit&&!curFit&&next.size<current.size)best=next;
            else if(curFit)best=current;
          }else if(next.size<current.size){
            best=next;
          }
          return best;
        });
      }
      return maybeRetry(blob).then(function(finalBlob){
        groups.forEach(function(g){g.contents=null;g.blobPromise=null;});
        var note;
        if(set.targetBytes){
          note=finalBlob.size<=set.targetBytes
            ?"Target tercapai. Teks tetap bisa disalin."
            :"Target tak tercapai, hasil terkecil. Teks tetap bisa disalin.";
        }else{
          note="Teks tetap bisa disalin.";
        }
        return {blob:finalBlob,ext:"pdf",note:note,embedded:true,
          attempts:attempts,imageGroups:groups.length};
      });
    });
  });
}
/* ---- fallback rasterisasi (halaman digambar ulang) ---- */
function renderPageJpeg(pdf,pageNo,maxWidth,q,canvas){
  checkCancel();
  return pdf.getPage(pageNo).then(function(page){
    var base=page.getViewport({scale:1});
    var scale=Math.min(maxWidth/base.width,(maxWidth*1.5)/base.height,3.2,
      Math.sqrt(LIMITS.canvasPixels/Math.max(1,base.width*base.height)));
    var vp=page.getViewport({scale:scale});
    var c=canvas||document.createElement("canvas");
    c.width=Math.max(1,Math.round(vp.width));
    c.height=Math.max(1,Math.round(vp.height));
    var ctx=c.getContext("2d");
    ctx.fillStyle="#ffffff";ctx.fillRect(0,0,c.width,c.height);
    var renderTask=page.render({canvasContext:ctx,viewport:vp});
    if(activeRun)activeRun.renderTask=renderTask;
    return renderTask.promise.then(function(){
      return canvasBlob(c,"image/jpeg",q);
    }).then(function(jpg){
      if(page.cleanup)page.cleanup();
      if(!canvas){c.width=0;c.height=0;}
      return {blob:jpg,w:base.width,h:base.height};
    });
  });
}
function samplePages(total){
  if(total<=3){
    var all=[];for(var i=1;i<=total;i++)all.push(i);return all;
  }
  return [1,Math.ceil(total/2),total].filter(function(v,i,a){
    return a.indexOf(v)===i;
  });
}
/* Perkiraan ukuran dari halaman contoh. Blob contoh disimpan
   supaya bisa dipakai ulang di render penuh bila parameternya
   sama persis (tidak render dua kali untuk halaman yang sama). */
function estimatePdfSize(pdf,samples,maxWidth,q){
  var sum=0,cache={},canvas=document.createElement("canvas");
  var chain=Promise.resolve();
  samples.forEach(function(pageNo){
    chain=chain.then(function(){
      return renderPageJpeg(pdf,pageNo,maxWidth,q,canvas).then(function(r){
        sum+=r.blob.size;cache[pageNo]=r;
      });
    });
  });
  return chain.then(function(){
    canvas.width=0;canvas.height=0;
    return {est:Math.round((sum/samples.length)*pdf.numPages+
      pdf.numPages*700+12000),cache:cache};
  });
}
function renderPdfAttempt(pdf,maxWidth,q,onProgress,cache){
  pdfLibsReady();
  return PDFLib.PDFDocument.create().then(function(out){
    var total=pdf.numPages;
    var canvas=document.createElement("canvas");
    var lastYield=Date.now();
    var loop=function(i){
      checkCancel();
      if(i>total)return Promise.resolve();
      var cached=cache&&cache[i];
      var job=cached?Promise.resolve(cached)
        :renderPageJpeg(pdf,i,maxWidth,q,canvas);
      return job.then(function(r){
        return r.blob.arrayBuffer().then(function(buf){
          return out.embedJpg(buf);
        }).then(function(img){
          var p=out.addPage([r.w,r.h]);
          p.drawImage(img,{x:0,y:0,width:r.w,height:r.h});
          if(onProgress)onProgress(i/total);
          /* Beri napas ke UI hanya bila sudah lama bekerja,
             bukan tiap halaman. */
          if(Date.now()-lastYield>60){
            lastYield=Date.now();
            return sleep(0).then(function(){return loop(i+1);});
          }
          return loop(i+1);
        });
      });
    };
    return loop(1).then(function(){
      canvas.width=0;canvas.height=0;
      return out.save({useObjectStreams:true});
    });
  }).then(function(bytes){
    return new Blob([bytes],{type:"application/pdf"});
  });
}
/* Parameter kualitas PDF sebagai satu angka t (0..1):
   t=1 lebar 2200px kualitas 0,92 · t=0 lebar 520px kualitas 0,28. */
function pdfParams(t){
  return {maxWidth:Math.round(520+t*1680),q:0.28+t*0.64};
}
function compressPdfRaster(bytes,file,set,onProgress,onStatus){
  return loadLib("pdfjs").then(function(){
    if(window.pdfjsLib){
      pdfjsLib.GlobalWorkerOptions.workerSrc="assets/pdf.worker.min.js";
    }
    return openPdf(bytes.slice());
  }).then(function(pdf){
    if(pdf.numPages>LIMITS.pdfPages){
      if(pdf.destroy)pdf.destroy();
      throw new Error("PDF terlalu panjang (di atas "+LIMITS.pdfPages+" halaman).");
    }
    var note="Teks PDF jadi gambar. Lossless = teks utuh.";
    var samples=samplePages(pdf.numPages);
    var goal=set.targetBytes||Math.round(file.size*0.6);
    var t=set.targetBytes
      ?Math.max(0.08,Math.min(0.9,0.15+0.75*(set.targetBytes/file.size)))
      :(set.mode==="otomatis"?0.64:0.08+(set.quality/100)*0.82);
    if(onStatus)onStatus(set.targetBytes
      ?"Mencari kualitas untuk "+formatBytes(set.targetBytes)+"…"
      :"Mengompres…");
    var sampleRounds=0,cache=null,cacheT=null;
    function calibrate(){
      var p=pdfParams(t);
      return estimatePdfSize(pdf,samples,p.maxWidth,p.q).then(function(r){
        sampleRounds++;
        cache=r.cache;cacheT=t;
        if(onProgress)onProgress(0.04*sampleRounds);
        var est=r.est;
        var closeEnough=set.targetBytes
          ?(est<=goal&&est>=goal*0.88)
          :(est<file.size*0.72||t<=0.3);
        if(closeEnough||sampleRounds>=2)return null;
        /* Ukuran hasil ~ t^2,4 (lebar dan kualitas bergerak
           bersama), jadi koreksinya langsung melompat dekat. */
        var tNext=Math.max(0.02,Math.min(0.97,
          t*Math.pow(goal/Math.max(1,est),1/2.4)));
        if(Math.abs(tNext-t)<0.03)return null;
        t=tNext;
        if(Math.abs(t-cacheT)>0.001)cache=null;
        return calibrate();
      });
    }
    return calibrate().then(function(){
      var attempts=0,bestFit=null,smallest=null;
      function attempt(){
        checkCancel();
        attempts++;
        var p=pdfParams(t);
        var useCache=(cache&&Math.abs(cacheT-t)<0.001)?cache:null;
        return renderPdfAttempt(pdf,p.maxWidth,p.q,function(frac){
          if(onProgress)onProgress(0.1+frac*0.9);
        },useCache).then(function(blob){
          if(!smallest||blob.size<smallest.size)smallest=blob;
          if(set.targetBytes){
            if(blob.size<=set.targetBytes&&
               (!bestFit||blob.size>bestFit.size))bestFit=blob;
            var inBand=blob.size<=set.targetBytes&&
              blob.size>=set.targetBytes*0.9;
            if(inBand||attempts>=2)return bestFit||smallest;
            if(blob.size<set.targetBytes*0.82&&t>=0.93)return bestFit;
            var tNext=Math.max(0.02,Math.min(0.97,
              t*Math.pow(set.targetBytes/blob.size,1/2.4)*
              (blob.size>set.targetBytes?0.98:1)));
            if(Math.abs(tNext-t)<0.02)return bestFit||smallest;
            t=tNext;cache=null;
            if(onStatus)onStatus(blob.size>set.targetBytes
              ?"Menurunkan kualitas…":"Menaikkan kualitas…");
            return attempt();
          }
          if(blob.size<file.size||attempts>=2)return smallest;
          t=Math.max(0.02,t*Math.pow((file.size*0.7)/blob.size,1/2.4));
          cache=null;
          if(onStatus)onStatus("Menurunkan kualitas…");
          return attempt();
        });
      }
      return attempt().then(function(blob){
        if(pdf.destroy)pdf.destroy();
        if(blob.size>=file.size){
          return compressPdfLossless(bytes,file.size).then(function(res){
            return {blob:res.blob,ext:"pdf",
              note:set.targetBytes
                ?"Target tak tercapai, isi asli dipertahankan, metadata dibersihkan."
                :"Sudah sangat efisien, metadata dibersihkan. Coba Lossless."};
          });
        }
        var prefix="";
        if(set.targetBytes){
          prefix=blob.size<=set.targetBytes
            ?"Target tercapai. "
            :"Target tak tercapai, hasil terkecil. ";
        }
        return {blob:blob,ext:"pdf",note:prefix+note,embedded:false,
          attempts:attempts};
      });
    });
  });
}
function compressPdf(file,set,onProgress,onStatus){
  return file.arrayBuffer().then(function(buf){
    var bytes=new Uint8Array(buf);
    if(set.mode==="lossless")return compressPdfLossless(bytes,file.size);
    if(set.targetBytes&&file.size<=set.targetBytes){
      return compressPdfLossless(bytes,file.size).then(function(res){
        return {blob:res.blob,ext:"pdf",note:"Sudah di bawah target, metadata dibersihkan."};
      });
    }
    /* Gambar tertanam dulu: teks utuh dan jauh lebih cepat.
       pdf.js (320 KB) hanya dimuat bila fallback benar-benar perlu. */
    return compressPdfEmbedded(bytes,file.size,set,onProgress,onStatus)
      .then(function(res){
        if(res&&!(set.targetBytes&&res.blob.size>set.targetBytes)){
          return res;
        }
        if(res&&res.blob.size>=file.size&&!set.targetBytes){
          return compressPdfLossless(bytes,file.size).then(function(lossless){
            return {blob:lossless.blob,ext:"pdf",
              note:"Sudah sangat efisien, metadata dibersihkan. Coba Lossless."};
          });
        }
        /* Target belum tercapai lewat gambar tertanam: coba
           rasterisasi, ambil yang lebih kecil, catat apa adanya. */
        return compressPdfRaster(bytes,file,set,onProgress,onStatus)
          .then(function(raster){
            if(res&&raster.blob.size>=res.blob.size)return res;
            return raster;
          },function(err){
            if(res&&!(err&&err.cancelled))return res;
            throw err;
          });
      },function(err){
        if(err&&err.cancelled)throw err;
        if(/encrypt|password/i.test(err&&err.message||"")){
          throw new Error("PDF terkunci kata sandi.");
        }
        if(/terlalu panjang/.test(err&&err.message||""))throw err;
        return compressPdfRaster(bytes,file,set,onProgress,onStatus)
          .catch(function(rasterErr){
            if(rasterErr&&/password|encrypt/i.test(rasterErr.message||"")){
              throw new Error("PDF terkunci kata sandi.");
            }
            throw rasterErr;
          });
      });
  });
}

/* ================= mesin Word / PPT =================
   Arsip dibuka dan diekstrak SEKALI. Gambar di dalamnya dipilah:
   yang kecil atau sudah efisien dilewati tanpa decode, duplikat
   diencode sekali, sisanya diencode paralel di worker dengan
   anggaran ukuran per gambar (mode Kustom) sehingga tidak perlu
   membongkar-memasang arsip berkali-kali untuk mencari kualitas.
   Struktur dokumen dan kemampuan edit dipertahankan; media yang
   sudah terkompres disimpan STORE supaya ZIP tidak membuang CPU
   mengompres ulang JPEG. */
function compressOffice(file,set,onProgress,onStatus){
  if(!window.JSZip)throw new Error("Pustaka arsip gagal dimuat.");
  var ext=extOf(file.name);
  var mime=ext==="pptx"
    ?"application/vnd.openxmlformats-officedocument.presentationml.presentation"
    :"application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  var belowTarget=!!(set.targetBytes&&file.size<=set.targetBytes);
  return file.arrayBuffer().then(function(buf){
    return JSZip.loadAsync(buf);
  }).then(function(zip){
    var entryCount=0,uncompressed=0,hasMain=false;
    var mainPath=ext==="pptx"?"ppt/presentation.xml":"word/document.xml";
    var entries=[];
    zip.forEach(function(path,entry){
      entryCount++;
      if(path===mainPath)hasMain=true;
      if(entry._data&&entry._data.uncompressedSize){
        uncompressed+=entry._data.uncompressedSize;
      }
      entries.push(entry);
    });
    if(!hasMain)throw new Error("Isi file bukan dokumen "+(ext==="pptx"?"PPT":"Word")+" yang valid.");
    if(entryCount>LIMITS.zipEntries)throw new Error("Dokumen terlalu kompleks (terlalu banyak isi).");
    if(uncompressed>LIMITS.zipUncompressed)throw new Error("Dokumen terlalu besar setelah dibuka.");
    var mediaEntries=entries.filter(function(entry){
      return !entry.dir&&/(^|\/)media\/[^/]+\.(jpe?g|png|webp)$/i.test(entry.name);
    });
    if(mediaEntries.length>LIMITS.zipMedia)throw new Error("Terlalu banyak gambar di dalam dokumen.");
    var mediaPaths={};
    mediaEntries.forEach(function(e){mediaPaths[e.name]=true;});
    /* Perkiraan byte tetap (bukan media) dari ukuran terkompres
       aslinya, untuk membagi anggaran target sebelum encode. */
    var fixedEstimate=entries.reduce(function(t,entry){
      if(entry.dir||mediaPaths[entry.name])return t;
      var cs=entry._data&&entry._data.compressedSize;
      return t+(cs||(entry._data&&entry._data.uncompressedSize)||0)+90;
    },1200);
    if(onStatus&&set.targetBytes){
      onStatus("Mencari kualitas untuk "+formatBytes(set.targetBytes)+"…");
    }
    /* Ekstrak media sekali saja. */
    return mapLimit(mediaEntries,4,function(entry){
      checkCancel();
      return entry.async("arraybuffer").then(function(ab){
        var bytes=new Uint8Array(ab);
        var imgExt=extOf(entry.name);
        return {entry:entry,path:entry.name,currentPath:entry.name,
          ext:imgExt,bytes:bytes,size:bytes.length,
          blob:new Blob([bytes]),dims:imageDims(bytes,imgExt),
          hash:imgExt+":"+sampleHash(bytes)};
      });
    }).then(function(media){
      if(onProgress)onProgress(0.08);
      /* Kelompokkan duplikat dan pilah yang layak dikompres. */
      var groups=[],byHash={};
      media.forEach(function(m){
        var g=byHash[m.hash];
        if(!g){
          g={hash:m.hash,ext:m.ext,size:m.size,blob:m.blob,dims:m.dims,
            members:[],candidate:null,candidateKey:"",skip:false};
          byHash[m.hash]=g;groups.push(g);
        }
        g.members.push(m);
      });
      var ratio=set.targetBytes?set.targetBytes/file.size:0.5;
      groups.forEach(function(g){
        var maxDim=g.dims?Math.max(g.dims.width,g.dims.height):0;
        var pixels=g.dims?g.dims.width*g.dims.height:0;
        var bpp=pixels>0?g.size/pixels:1;
        if(set.mode==="lossless"||belowTarget){
          /* Lossless: hanya PNG besar yang layak diencode ulang,
             JPEG/WebP cukup dibersihkan metadatanya. */
          g.skip=g.size<24*1024;
        }else if(g.size<(ratio<0.35?12*1024:24*1024)){
          g.skip=true; /* terlalu kecil, hematnya tidak berarti */
        }else if(pixels>0&&bpp<0.1&&maxDim<=2048&&ratio>=0.35){
          g.skip=true; /* sudah efisien */
        }else if(maxDim>0&&maxDim<=640&&g.size<80*1024&&ratio>=0.35){
          g.skip=true;
        }
      });
      var active=groups.filter(function(g){return !g.skip;});
      var skippedBytes=groups.reduce(function(t,g){
        return t+(g.skip?g.size*g.members.length:0);
      },0);
      var activeStored=active.reduce(function(t,g){
        return t+g.size*g.members.length;
      },0);
      var maxDimCap=set.targetBytes
        ?(ratio>0.7?2560:ratio>0.45?2048:ratio>0.28?1600:1280)
        :1920;
      function budgetFor(g,scale){
        var mediaBudget=set.targetBytes-fixedEstimate-skippedBytes;
        var share=activeStored>0
          ?mediaBudget*(g.size*g.members.length)/activeStored:0;
        return Math.max(6*1024,Math.floor(share/g.members.length*scale));
      }
      var changed=0;
      function encodeGroup(g,scale){
        checkCancel();
        var planKey,call;
        if(set.mode==="lossless"||belowTarget){
          planKey="lossless";
          call=function(){
            return compressImage(g.blob,g.ext,{mode:"lossless"},
              {keepFormat:true,allowJpegConvert:false});
          };
        }else if(set.targetBytes){
          var budget=budgetFor(g,scale);
          if(budget>=g.size*0.985){
            g.candidate=null;g.candidateKey="keep";
            return Promise.resolve(null);
          }
          planKey="target:"+budget+":"+maxDimCap;
          call=function(){
            return compressImage(g.blob,g.ext,{mode:"kustom"},
              {keepFormat:true,allowJpegConvert:true,
               targetBytes:budget,maxDimCap:maxDimCap});
          };
        }else if(set.mode==="otomatis"){
          planKey="auto:"+maxDimCap;
          call=function(){
            return compressImage(g.blob,g.ext,{mode:"otomatis"},
              {keepFormat:true,allowJpegConvert:true,maxDimCap:maxDimCap});
          };
        }else{
          planKey="quality:"+set.quality+":"+maxDimCap;
          call=function(){
            return compressImage(g.blob,g.ext,
              {mode:"kustom",quality:set.quality},
              {keepFormat:true,allowJpegConvert:true,maxDimCap:maxDimCap});
          };
        }
        if(g.candidateKey===planKey)return Promise.resolve(g.candidate);
        return call().then(function(res){
          g.candidate=(res&&res.blob.size<g.size)
            ?{blob:res.blob,ext:res.ext,size:res.blob.size}:null;
          g.candidateKey=planKey;
          return g.candidate;
        }).catch(function(err){
          if(err&&err.cancelled)throw err;
          g.candidate=null;g.candidateKey=planKey;
          return null;
        });
      }
      function encodeActive(scale){
        var done=0;
        return mapLimit(active,workerPoolSize(),function(g){
          return encodeGroup(g,scale).then(function(cand){
            done++;
            if(onProgress&&active.length){
              onProgress(0.08+0.8*done/active.length);
            }
            return cand;
          });
        });
      }
      function predictedSize(){
        var total=fixedEstimate;
        groups.forEach(function(g){
          var per=g.candidate?g.candidate.size:g.size;
          total+=per*g.members.length+90*g.members.length;
        });
        return total;
      }
      var renames={};
      function assemble(){
        changed=0;
        groups.forEach(function(g){
          g.members.forEach(function(m){
            if(g.candidate){
              changed++;
              var newExt=g.candidate.ext;
              var newPath=m.currentPath.replace(/\.[^.]+$/,"."+newExt);
              if(newPath!==m.currentPath){
                zip.remove(m.currentPath);
                renames[m.path]=newPath;
                m.currentPath=newPath;
              }
              zip.file(m.currentPath,g.candidate.blob,
                {compression:"STORE"});
            }else if(set.mode==="lossless"||belowTarget||!active.length){
              zip.file(m.currentPath,m.blob,{compression:"DEFLATE",
                compressionOptions:{level:6}});
            }else{
              /* Media utuh disimpan STORE: JPEG/PNG tidak perlu
                 di-DEFLATE ulang, itu buang CPU tanpa hemat. */
              zip.file(m.currentPath,m.blob,{compression:"STORE"});
            }
          });
        });
        var renamed=Object.keys(renames);
        var xmlFiles=[];
        zip.forEach(function(path,entry){
          if(!entry.dir&&(/\.(xml|rels)$/i.test(path)))xmlFiles.push(entry);
        });
        var xmlStep=mapLimit(xmlFiles,4,function(entry){
          return entry.async("string").then(function(text){
            var out=text;
            renamed.forEach(function(oldPath){
              var oldBase=oldPath.split("/").pop();
              var newBase=renames[oldPath].split("/").pop();
              out=out.split(oldBase).join(newBase);
            });
            if(entry.name==="_rels/.rels"){
              /* Thumbnail & properti kustom dihapus di bawah:
                 rujukannya juga harus dibuang, kalau tidak paket
                 Office dianggap rusak oleh Word/PowerPoint. */
              out=out.replace(/<Relationship\b[^>]*\/>/g,function(tag){
                return /docProps\/(custom\.xml|thumbnail\.)/.test(tag)
                  ?"":tag;
              });
            }
            if(/\[Content_Types\]\.xml$/i.test(entry.name)){
              out=out.replace(/<Override\b[^>]*\/>/g,function(tag){
                return /docProps\/custom\.xml/.test(tag)?"":tag;
              });
              if(renamed.length&&!/Extension="jpg"/i.test(out)){
                out=out.replace(/<\/Types>/i,
                  '<Default Extension="jpg" ContentType="image/jpeg"/></Types>');
              }
            }
            if(out!==text)zip.file(entry.name,out);
          }).catch(function(){});
        });
        return xmlStep.then(function(){
          checkCancel();
          zip.remove("docProps/custom.xml");
          zip.remove("docProps/thumbnail.jpeg");
          zip.remove("docProps/thumbnail.jpg");
          if(zip.file("docProps/core.xml")){
            zip.file("docProps/core.xml",
              '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
              '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '+
              'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" '+
              'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'+
              '<dc:creator></dc:creator><cp:lastModifiedBy></cp:lastModifiedBy>'+
              '</cp:coreProperties>');
          }
          return zip.generateAsync({type:"blob",mimeType:mime,
            compression:"DEFLATE",compressionOptions:{level:6}},
            function(meta){
              if(onProgress)onProgress(0.9+0.1*(meta.percent/100));
            });
        }).then(function(blob){
          return {blob:blob,mediaCount:media.length,changed:changed};
        });
      }
      function finish(res,extra){
        var note=res.mediaCount===0
          ?"Tidak ada gambar di dalamnya."
          :(res.changed+" dari "+res.mediaCount+" gambar dikompres.");
        if(res.blob.size>=file.size){
          if(res.blob.size<=file.size*1.02){
            return {blob:res.blob,ext:ext,
              note:(extra?extra+" ":"")+"Sudah sekecil mungkin, metadata dibersihkan."};
          }
          return {blob:file,ext:ext,
            note:"Sudah sekecil mungkin. Metadata asli masih ada di file ini."};
        }
        return {blob:res.blob,ext:ext,
          note:(extra?extra+" ":"")+note+" Metadata dibersihkan."};
      }
      if(!active.length){
        return assemble().then(function(res){
          return finish(res,belowTarget?"Sudah di bawah target."
            :(set.targetBytes
              ?(res.blob.size<=set.targetBytes
                ?"Target tercapai.":"Target tak tercapai.")
              :""));
        });
      }
      return encodeActive(1).then(function(){
        if(!set.targetBytes)return assemble();
        /* Koreksi satu kali dari prediksi ukuran akhir, sebelum
           arsip dimasak: anggaran digeser, hanya grup yang perlu
           diencode ulang dari blob aslinya. */
        var predicted=predictedSize();
        var scale=null;
        if(predicted>set.targetBytes){
          scale=Math.max(0.3,(set.targetBytes-fixedEstimate-skippedBytes)/
            Math.max(1,predicted-fixedEstimate-skippedBytes)*0.98);
        }else if(predicted<set.targetBytes*0.8){
          scale=Math.min(1.6,(set.targetBytes-fixedEstimate-skippedBytes)/
            Math.max(1,predicted-fixedEstimate-skippedBytes)*0.97);
        }
        if(scale==null||Math.abs(scale-1)<0.04)return assemble();
        if(onStatus)onStatus(scale<1?"Menyesuaikan kualitas…":"Menaikkan kualitas…");
        return encodeActive(scale).then(assemble);
      }).then(function(res){
        if(set.targetBytes&&res.blob.size>set.targetBytes){
          /* Prediksi meleset: satu koreksi terakhir dari ukuran
             nyata, lalu masak ulang. */
          var scale=Math.max(0.3,
            (set.targetBytes-fixedEstimate-skippedBytes)/
            Math.max(1,res.blob.size-fixedEstimate-skippedBytes)*0.97);
          if(scale<0.97){
            return encodeActive(scale).then(assemble).then(function(res2){
              var best=res2.blob.size<res.blob.size?res2:res;
              return finish(best,best.blob.size<=set.targetBytes
                ?"Target tercapai.":"Target tak tercapai, hasil terkecil.");
            });
          }
          return finish(res,"Target tak tercapai, hasil terkecil.");
        }
        return finish(res,belowTarget?"Sudah di bawah target."
          :(set.targetBytes?"Target tercapai.":""));
      });
    });
  });
}

/* ================= daftar file & proses ================= */
var dropZone=$("dropZone");
var nextId=1;

/* Nama hasil selalu berbeda dari nama asli: akhiran -compress
   sebelum ekstensi hasil (foto.png -> foto-compress.webp).
   Tidak didobel bila nama asli sudah berakhiran -compress. */
function resultName(item){
  var base=baseOf(item.file.name)||"file";
  if(!/-compress$/i.test(base))base+="-compress";
  return item.resultExt?base+"."+item.resultExt:base;
}
var ZIP_RESULT_NAME="kecilkanfile-compress.zip";
/* ---- pratinjau hasil: lihat dulu, baru unduh ---- */
/* keepDownload=true saat pratinjau dibuat ulang untuk hasil yang
   sama: URL unduh TIDAK boleh dicabut, karena anchor Unduh yang
   sudah tampil masih menunjuk ke URL itu. Dulu URL-nya dicabut di
   sini lalu dipakai lagi, dan Chrome Android gagal mengunduh
   file besar dengan pesan "Kesalahan jaringan". */
function cleanupPreview(item,keepDownload){
  if(item.previewUrl){URL.revokeObjectURL(item.previewUrl);item.previewUrl=null;}
  if(item.origPreviewUrl){URL.revokeObjectURL(item.origPreviewUrl);item.origPreviewUrl=null;}
  if(item.downloadUrl&&!keepDownload){
    URL.revokeObjectURL(item.downloadUrl);
    item.downloadUrl=null;item.downloadBlob=null;
  }
  item._shareCheckedFor=null;item._canShare=false;
  item.previewLoading=false;item.previewNone=false;item.previewError="";
  item.previewSameBytes=false;
  item.previewPending=false;item.previewStarted=false;
}
function firstOfficeMedia(zip,kind){
  var media=[];
  zip.forEach(function(path,entry){
    if(!entry.dir&&/(^|\/)media\/[^/]+\.(jpe?g|png|webp)$/i.test(path))media.push(entry);
  });
  if(!media.length)return Promise.resolve(null);
  var byName={};
  media.forEach(function(e){byName[e.name]=e;});
  var mainPath=kind==="word"?"word/document.xml":"ppt/slides/slide1.xml";
  var relsPath=kind==="word"?"word/_rels/document.xml.rels":"ppt/slides/_rels/slide1.xml.rels";
  var baseDir=kind==="word"?"word/":"ppt/slides/";
  var main=zip.file(mainPath),rels=zip.file(relsPath);
  if(!main||!rels){
    media.sort(function(a,b){return a.name<b.name?-1:1;});
    return Promise.resolve(media[0]);
  }
  return Promise.all([main.async("string"),rels.async("string")]).then(function(texts){
    var embed=/r:embed="([^"]+)"/.exec(texts[0]);
    if(!embed)return null;
    var relRe=new RegExp('Id="'+embed[1]+'"[^>]*Target="([^"]+)"');
    var rel=relRe.exec(texts[1])||
      new RegExp('Target="([^"]+)"[^>]*Id="'+embed[1]+'"').exec(texts[1]);
    if(!rel)return null;
    var target=rel[1].replace(/^\//,"");
    var parts=(baseDir+target).split("/"),stack=[];
    parts.forEach(function(part){
      if(part==="..")stack.pop();
      else if(part&&part!==".")stack.push(part);
    });
    return byName[stack.join("/")]||null;
  }).then(function(entry){
    if(entry)return entry;
    media.sort(function(a,b){return a.name<b.name?-1:1;});
    return media[0];
  }).catch(function(){
    media.sort(function(a,b){return a.name<b.name?-1:1;});
    return media[0];
  });
}
function makePreview(item,force){
  if(item.status!=="done"||!item.resultBlob)return;
  /* Pratinjau PDF/Word/PPT itu berat (render halaman / bongkar
     arsip): jangan dikerjakan untuk semua hasil sekaligus.
     Tunda sampai kartunya mendekati layar (IntersectionObserver
     di render) atau pengguna membuka isinya. URL unduh tetap
     disiapkan sekarang supaya tombol Unduh siap diklik. */
  if(item.kind!=="gambar"&&!force&&!item.previewStarted){
    ensureDownloadUrl(item);
    item.previewPending=true;
    render();
    return;
  }
  cleanupPreview(item,true);
  item.previewStarted=true;
  var resultBlob=item.resultBlob;
  ensureDownloadUrl(item);
  function stillCurrent(){
    return item.status==="done"&&item.resultBlob===resultBlob&&
      state.items.some(function(x){return x.id===item.id;});
  }
  if(item.kind==="gambar"){
    /* Dua sumber yang benar-benar berbeda: file asli pengguna dan blob
       hasil kompres. Kalau hasil kompres memang byte yang sama dengan
       asli (sudah optimal / di bawah target / lossless), salin blob-nya
       supaya pratinjau hasil tetap objek tersendiri, bukan URL/objek
       yang sama dengan pratinjau asli. */
    item.origPreviewUrl=URL.createObjectURL(item.file);
    var hasilBlob=(resultBlob===item.file)
      ? new Blob([resultBlob],{type:resultBlob.type||item.file.type})
      : resultBlob;
    item.previewUrl=URL.createObjectURL(hasilBlob);
    item.previewSameBytes=(resultBlob===item.file);
    render();
    return;
  }
  item.previewLoading=true;
  render();
  var job;
  if(item.kind==="pdf"){
    job=ensureLibsFor("pdf","preview").then(function(){
      return resultBlob.arrayBuffer();
    }).then(function(buf){
      return openPdf(new Uint8Array(buf));
    }).then(function(pdf){
      return pdf.getPage(1).then(function(page){
        var base=page.getViewport({scale:1});
        var scale=Math.min(720/base.width,2);
        var vp=page.getViewport({scale:scale});
        var canvas=document.createElement("canvas");
        canvas.width=Math.max(1,Math.round(vp.width));
        canvas.height=Math.max(1,Math.round(vp.height));
        var ctx=canvas.getContext("2d");
        ctx.fillStyle="#ffffff";ctx.fillRect(0,0,canvas.width,canvas.height);
        return page.render({canvasContext:ctx,viewport:vp}).promise.then(function(){
          return canvasBlob(canvas,"image/jpeg",0.85);
        });
      });
    });
  }else{
    /* Word/PPT: gambar pertama menurut urutan dokumen (r:embed pertama
       di document.xml / slide1.xml), bukan urutan abjad nama file. */
    job=ensureLibsFor(item.kind).then(function(){
      return resultBlob.arrayBuffer();
    }).then(function(buf){
      return JSZip.loadAsync(buf);
    }).then(function(zip){
      return firstOfficeMedia(zip,item.kind).then(function(entry){
        if(!entry)return null;
        var e=extOf(entry.name);
        var mime=e==="png"?"image/png":e==="webp"?"image/webp":"image/jpeg";
        return entry.async("blob").then(function(b){
          return new Blob([b],{type:mime});
        });
      });
    });
  }
  job.then(function(blob){
    if(!stillCurrent())return;
    item.previewLoading=false;
    if(blob)item.previewUrl=URL.createObjectURL(blob);
    else item.previewNone=true;
    render();
  }).catch(function(){
    if(!stillCurrent())return;
    item.previewLoading=false;
    item.previewError="Pratinjau tidak tersedia.";
    render();
  });
}
/* ---- pembanding gambar: satu foto, garis geser asli | hasil ---- */
function initCompare(frame,item){
  if(!frame)return;
  frame._compareItem=item;
  var range=frame.querySelector(".cmp-range");
  var before=frame.querySelector(".cmp-before");
  function setPos(v){
    var pos=Math.max(0,Math.min(100,parseFloat(v)||0));
    frame.style.setProperty("--pos",pos+"%");
    if(frame._compareItem)frame._compareItem.comparePos=pos;
    if(range){
      range.value=pos;
      range.setAttribute("aria-valuetext","Asli "+Math.round(pos)+" persen, hasil "+Math.round(100-pos)+" persen");
    }
    return pos;
  }
  frame._setComparePos=setPos;
  setPos((item&&item.comparePos!=null)?item.comparePos:50);
  if(before){
    var applyRatio=function(){
      if(!before.naturalWidth||!before.naturalHeight)return;
      var ratio=before.naturalWidth/before.naturalHeight;
      frame.style.setProperty("--ratio",String(Math.max(0.66,Math.min(1.9,ratio))));
      frame.classList.toggle("portrait",ratio<1);
    };
    before.onload=applyRatio;
    if(before.complete&&before.naturalWidth)applyRatio();
  }
  if(frame.dataset.compareInit)return;
  frame.dataset.compareInit="1";
  if(range)range.addEventListener("input",function(){frame._setComparePos(range.value);});
  /* Seret langsung di foto: garis tepat di bawah jari/mouse.
     Range tetap ada untuk keyboard & pembaca layar. */
  var dragging=false;
  function posFromEvent(ev){
    var r=frame.getBoundingClientRect();
    if(!r.width)return;
    frame._setComparePos((ev.clientX-r.left)/r.width*100);
  }
  frame.addEventListener("pointerdown",function(ev){
    if(ev.button!=null&&ev.button>0)return;
    dragging=true;
    try{frame.setPointerCapture(ev.pointerId);}catch(e){}
    posFromEvent(ev);
    if(range)range.focus({preventScroll:true});
  });
  frame.addEventListener("pointermove",function(ev){
    if(dragging)posFromEvent(ev);
  });
  ["pointerup","pointercancel"].forEach(function(type){
    frame.addEventListener(type,function(){dragging=false;});
  });
}
function compareHtml(item){
  var pos=(item.comparePos!=null)?item.comparePos:50;
  return '<div class="compare-wrap">'+
    '<div class="compare" data-compare style="--pos:'+pos+'%">'+
    '<img class="cmp-after" src="'+item.previewUrl+'" data-preview-source="hasil" data-bytes="'+item.resultBlob.size+'" alt="Hasil kompres '+escapeHtml(resultName(item))+'">'+
    '<img class="cmp-before" src="'+item.origPreviewUrl+'" data-preview-source="asli" data-bytes="'+item.file.size+'" alt="Gambar asli '+escapeHtml(item.file.name)+'">'+
    '<span class="cmp-label left">Asli · '+formatBytes(item.file.size)+'</span>'+
    '<span class="cmp-label right">Hasil · '+formatBytes(item.resultBlob.size)+(item.previewSameBytes?" · sudah optimal":"")+'</span>'+
    '<span class="cmp-line" aria-hidden="true"><span class="cmp-knob">&lsaquo;&rsaquo;</span></span>'+
    '<input class="cmp-range" type="range" min="0" max="100" step="0.1" value="'+pos+'" aria-label="Geser untuk membandingkan gambar asli dan hasil kompres '+escapeHtml(item.file.name)+'">'+
    '</div>'+
    '<div class="compare-bar"><span class="compare-hint">Geser garisnya buat bandingkan</span>'+
    '<button type="button" class="btn btn-small" data-open-preview aria-label="Perbesar pembanding '+escapeHtml(item.file.name)+'">Perbesar</button></div>'+
    '</div>';
}

/* ---- modal pratinjau: gambar besar + slider + zoom, PDF per halaman,
        Word/PPT isi teks & gambar yang terbaca ---- */
var pmItem=null,pmSession=0,pmObjectUrls=[],pmPdf=null,pmPage=1,pmPageCount=0,
    pmPageCache={},pmZoom=1,pmRatio=1.333;
function pmTrackUrl(url){pmObjectUrls.push(url);return url;}
function cleanupPmResources(){
  pmObjectUrls.forEach(function(u){try{URL.revokeObjectURL(u);}catch(e){}});
  pmObjectUrls=[];pmPageCache={};
  if(pmPdf){try{var p=pmPdf.destroy();if(p&&p.catch)p.catch(function(){});}catch(e){}pmPdf=null;}
  pmPage=1;pmPageCount=0;
}
function pmMetaText(item){
  var pct=item.file.size>0?Math.round((1-item.resultBlob.size/item.file.size)*100):0;
  return "Asli "+formatBytes(item.file.size)+" → Hasil "+formatBytes(item.resultBlob.size)+
    (pct>0?" · hemat "+pct+"%":" · ukuran sama")+
    (item.previewSameBytes?" · hasil sama dengan asli karena sudah optimal":"");
}
function fitPmCompare(){
  var wrap=$("pmCompareWrap");
  if(wrap.hidden)return;
  var scroll=$("pmScroll"),box=$("pmCompare");
  var availW=scroll.clientWidth||wrap.clientWidth;
  if(!availW)return;
  var maxH=parseFloat(getComputedStyle(scroll).maxHeight);
  if(!isFinite(maxH)||maxH<=0)maxH=window.innerHeight*0.64;
  var fitW=Math.min(availW,maxH*pmRatio);
  box.style.width=Math.max(120,Math.round(fitW*pmZoom))+"px";
  $("pmZoomVal").textContent=Math.round(pmZoom*100)+"%";
}
function setPmZoom(z){
  var scroll=$("pmScroll");
  var cx=(pmItem&&pmItem.comparePos!=null)?pmItem.comparePos/100:0.5;
  var cy=scroll.scrollHeight?((scroll.scrollTop+scroll.clientHeight/2)/scroll.scrollHeight):0.5;
  pmZoom=Math.max(1,Math.min(4,z));
  fitPmCompare();
  scroll.scrollLeft=Math.max(0,cx*scroll.scrollWidth-scroll.clientWidth/2);
  scroll.scrollTop=Math.max(0,cy*scroll.scrollHeight-scroll.clientHeight/2);
}
function openPreview(item){
  if(item.previewPending)makePreview(item,true);
  var session=++pmSession;
  cleanupPmResources();
  pmItem=item;
  $("pmTitle").textContent=resultName(item);
  $("pmMeta").textContent=pmMetaText(item);
  var dl=$("pmDownloadBtn");
  dl.href=ensureDownloadUrl(item)||"#";
  dl.setAttribute("download",resultName(item));
  restoreButton(dl);
  dl.textContent=itemShareRoute(item)?"Simpan file ini":"Unduh hasil ini";
  $("pmShareBtn").hidden=itemShareRoute(item)||!itemCanShare(item);
  $("pmCompareWrap").hidden=true;
  $("pmDoc").hidden=true;
  $("pmImg").hidden=true;
  $("pmPager").hidden=true;
  $("pmPagerSpacer").hidden=false;
  $("previewModal").hidden=false;
  if(item.kind==="gambar"){
    var frame=$("pmCompareFrame");
    var orig=$("pmOrigImg"),res=$("pmResultImg");
    orig.src=item.origPreviewUrl;
    orig.alt="Gambar asli "+item.file.name;
    orig.setAttribute("data-bytes",String(item.file.size));
    res.src=item.previewUrl;
    res.alt="Hasil kompres "+resultName(item);
    res.setAttribute("data-bytes",String(item.resultBlob.size));
    $("pmLabelOrig").textContent="Asli · "+formatBytes(item.file.size);
    $("pmLabelResult").textContent="Hasil · "+formatBytes(item.resultBlob.size);
    pmZoom=1;
    $("pmCompareWrap").hidden=false;
    initCompare(frame,item);
    var applyRatio=function(){
      if(session!==pmSession||!orig.naturalWidth)return;
      pmRatio=Math.max(0.3,Math.min(3.5,orig.naturalWidth/orig.naturalHeight));
      frame.style.setProperty("--ratio",String(Math.max(0.66,Math.min(1.9,pmRatio))));
      fitPmCompare();
    };
    if(orig.complete&&orig.naturalWidth)applyRatio();
    else orig.addEventListener("load",applyRatio);
    requestAnimationFrame(fitPmCompare);
    $("pmRange").focus();
  }else if(item.kind==="pdf"){
    $("pmPager").hidden=false;
    $("pmPagerSpacer").hidden=true;
    if(item.previewUrl){
      $("pmImg").src=item.previewUrl;
      $("pmImg").alt="Halaman pertama hasil kompres "+resultName(item);
      $("pmImg").hidden=false;
    }
    updatePager("Memuat halaman…");
    openPdfPreview(item,session);
    $("pmCloseBtn").focus();
  }else{
    $("pmDoc").hidden=false;
    $("pmDocNote").textContent="Memuat isi dokumen…";
    $("pmDocBody").innerHTML="";
    extractOfficePreview(item,session);
    $("pmCloseBtn").focus();
  }
}
function updatePager(info){
  $("pmPageInfo").textContent=info||("Halaman "+pmPage+" dari "+pmPageCount);
  $("pmPrevPage").disabled=!(pmPageCount&&pmPage>1);
  $("pmNextPage").disabled=!(pmPageCount&&pmPage<pmPageCount);
}
function openPdfPreview(item,session){
  ensureLibsFor("pdf","preview").then(function(){
    return item.resultBlob.arrayBuffer();
  }).then(function(buf){
    return openPdf(new Uint8Array(buf));
  }).then(function(pdf){
    if(session!==pmSession){try{pdf.destroy();}catch(e){}return;}
    pmPdf=pdf;pmPageCount=pdf.numPages;
    renderPmPage(1,session);
  }).catch(function(){
    if(session!==pmSession)return;
    updatePager("Pratinjau halaman tidak tersedia");
    if(!item.previewUrl){
      $("pmDoc").hidden=false;
      $("pmDocNote").textContent="Halaman PDF tidak bisa ditampilkan di browser ini. Unduh hasilnya untuk membuka di aplikasi PDF.";
      $("pmDocBody").innerHTML="";
    }
  });
}
function renderPmPage(n,session){
  if(!pmPdf)return;
  pmPage=Math.max(1,Math.min(pmPageCount,n));
  updatePager();
  if(pmPageCache[pmPage]){
    $("pmImg").src=pmPageCache[pmPage];
    $("pmImg").hidden=false;
    return;
  }
  var pageNo=pmPage;
  pmPdf.getPage(pageNo).then(function(page){
    var base=page.getViewport({scale:1});
    var scale=Math.min(1400/base.width,3);
    var pixels=base.width*scale*base.height*scale;
    if(pixels>8*1000*1000)scale*=Math.sqrt(8*1000*1000/pixels);
    var vp=page.getViewport({scale:scale});
    var canvas=document.createElement("canvas");
    canvas.width=Math.max(1,Math.round(vp.width));
    canvas.height=Math.max(1,Math.round(vp.height));
    var ctx=canvas.getContext("2d");
    ctx.fillStyle="#ffffff";ctx.fillRect(0,0,canvas.width,canvas.height);
    return page.render({canvasContext:ctx,viewport:vp}).promise.then(function(){
      return canvasBlob(canvas,"image/jpeg",0.88);
    });
  }).then(function(blob){
    if(session!==pmSession||!blob)return;
    var url=pmTrackUrl(URL.createObjectURL(blob));
    pmPageCache[pageNo]=url;
    if(pmPage===pageNo){
      $("pmImg").src=url;
      $("pmImg").alt="Halaman "+pageNo+" hasil kompres "+resultName(pmItem);
      $("pmImg").hidden=false;
    }
  }).catch(function(){
    if(session===pmSession)updatePager("Halaman "+pageNo+" gagal ditampilkan");
  });
}
$("pmPrevPage").addEventListener("click",function(){renderPmPage(pmPage-1,pmSession);});
$("pmNextPage").addEventListener("click",function(){renderPmPage(pmPage+1,pmSession);});
$("pmZoomIn").addEventListener("click",function(){setPmZoom(pmZoom*1.5);});
$("pmZoomOut").addEventListener("click",function(){setPmZoom(pmZoom/1.5);});
$("pmZoomReset").addEventListener("click",function(){setPmZoom(1);});
window.addEventListener("resize",function(){
  if(!$("previewModal").hidden)fitPmCompare();
});

/* Ekstrak isi Word/PPT dari file hasil: teks per paragraf/slide dan
   gambar tertanam. Tata letak asli tidak digambar ulang, jadi diberi
   keterangan jujur bahwa ini isi yang terbaca, bukan tampilan persis. */
function xmlCollectText(node,out){
  for(var i=0;i<node.childNodes.length;i++){
    var c=node.childNodes[i];
    if(c.nodeType!==1)continue;
    var ln=c.localName||"";
    if(ln==="t")out.push(c.textContent||"");
    else if(ln==="tab"||ln==="br"||ln==="cr")out.push(" ");
    else xmlCollectText(c,out);
  }
}
function xmlParagraphs(xmlText){
  var doc=new DOMParser().parseFromString(xmlText,"text/xml");
  if(doc.getElementsByTagName("parsererror").length)return [];
  var paras=doc.getElementsByTagNameNS("*","p"),result=[];
  for(var i=0;i<paras.length;i++){
    var parts=[];
    xmlCollectText(paras[i],parts);
    var text=parts.join("").replace(/\s+/g," ").trim();
    if(!text)continue;
    var heading=false;
    var style=paras[i].getElementsByTagNameNS("*","pStyle")[0];
    if(style){
      var val=style.getAttribute("w:val")||style.getAttribute("val")||"";
      heading=/heading|title|judul/i.test(val);
    }
    result.push({text:text,heading:heading});
  }
  return result;
}
function extractOfficePreview(item,session){
  ensureLibsFor(item.kind).then(function(){
    return item.resultBlob.arrayBuffer();
  }).then(function(buf){
    return JSZip.loadAsync(buf);
  }).then(function(zip){
    var sections=[];
    var jobs=[];
    if(item.kind==="word"){
      var main=zip.file("word/document.xml");
      if(!main)throw new Error("isi tidak terbaca");
      jobs.push(main.async("string").then(function(xml){
        sections.push({title:null,paras:xmlParagraphs(xml)});
      }));
    }else{
      var slides=[];
      zip.forEach(function(path,entry){
        var m=/^ppt\/slides\/slide(\d+)\.xml$/i.exec(path);
        if(m&&!entry.dir)slides.push({n:parseInt(m[1],10),entry:entry});
      });
      slides.sort(function(a,b){return a.n-b.n;});
      slides.forEach(function(s){
        jobs.push(s.entry.async("string").then(function(xml){
          sections[s.n]={title:"Slide "+s.n,paras:xmlParagraphs(xml)};
        }));
      });
    }
    var media=[];
    zip.forEach(function(path,entry){
      if(!entry.dir&&/(^|\/)media\/[^/]+\.(jpe?g|png|webp|gif|bmp)$/i.test(path))media.push(entry);
    });
    media.sort(function(a,b){return a.name<b.name?-1:1;});
    return Promise.all(jobs).then(function(){
      sections=sections.filter(Boolean);
      var urls=[],totalBytes=0,shown=0;
      var chain=Promise.resolve();
      media.slice(0,24).forEach(function(entry){
        chain=chain.then(function(){
          if(totalBytes>40*1024*1024)return;
          return entry.async("blob").then(function(b){
            totalBytes+=b.size;shown++;
            var e=extOf(entry.name);
            var mime=e==="png"?"image/png":e==="webp"?"image/webp":
              e==="gif"?"image/gif":e==="bmp"?"image/bmp":"image/jpeg";
            urls.push(pmTrackUrl(URL.createObjectURL(new Blob([b],{type:mime}))));
          });
        });
      });
      return chain.then(function(){
        return {sections:sections,urls:urls,mediaTotal:media.length,mediaShown:shown};
      });
    });
  }).then(function(data){
    if(session!==pmSession)return;
    var body=$("pmDocBody");
    body.innerHTML="";
    var paraCount=0,charCount=0,truncated=false;
    data.sections.forEach(function(sec){
      if(sec.title){
        var h=document.createElement("h4");
        h.textContent=sec.title;
        body.appendChild(h);
      }
      sec.paras.forEach(function(p){
        if(paraCount>=500||charCount>=40000){truncated=true;return;}
        paraCount++;charCount+=p.text.length;
        var el=document.createElement("p");
        el.className="pm-para"+(p.heading?" heading":"");
        el.textContent=p.text;
        body.appendChild(el);
      });
    });
    if(data.urls.length){
      var gh=document.createElement("h4");
      gh.textContent="Gambar di dalam file ("+data.mediaShown+
        (data.mediaTotal>data.mediaShown?" dari "+data.mediaTotal:"")+")";
      body.appendChild(gh);
      var gal=document.createElement("div");
      gal.className="pm-gallery";
      data.urls.forEach(function(url,i){
        var img=document.createElement("img");
        img.src=url;
        img.alt="Gambar "+(i+1)+" di dalam "+item.file.name;
        img.loading="lazy";
        gal.appendChild(img);
      });
      body.appendChild(gal);
    }
    if(!paraCount&&!data.urls.length){
      $("pmDocNote").textContent="Tidak ada teks atau gambar yang bisa ditampilkan dari file ini di browser. Unduh hasilnya untuk membuka di aplikasi aslinya.";
      return;
    }
    $("pmDocNote").textContent="Isi file hasil yang terbaca di browser — teks dan gambarnya saja. "+
      "Tata letak, font, dan animasi bisa berbeda dari aplikasi aslinya."+
      (truncated?" Sebagian isi tidak ditampilkan karena terlalu panjang.":"")+
      (data.mediaTotal>data.mediaShown?" Sebagian gambar tidak ditampilkan.":"");
  }).catch(function(){
    if(session!==pmSession)return;
    $("pmDocNote").textContent="Isi dokumen tidak bisa ditampilkan di browser ini. Unduh hasilnya untuk membuka di aplikasi aslinya.";
    $("pmDocBody").innerHTML="";
    if(item.previewUrl){
      $("pmImg").src=item.previewUrl;
      $("pmImg").hidden=false;
    }
  });
}
function closePreview(){
  pmSession++;
  $("previewModal").hidden=true;
  $("pmImg").removeAttribute("src");
  $("pmOrigImg").removeAttribute("src");
  $("pmResultImg").removeAttribute("src");
  cleanupPmResources();
  pmItem=null;
}
$("pmCloseBtn").addEventListener("click",closePreview);
$("previewModal").addEventListener("click",function(ev){
  if(ev.target===this)closePreview();
});
document.addEventListener("keydown",function(ev){
  if(ev.key==="Escape"&&!$("previewModal").hidden)closePreview();
});
$("pmDownloadBtn").addEventListener("click",function(ev){
  if(!pmItem)return;
  if(itemShareRoute(pmItem)){
    ev.preventDefault();
    saveBlob(pmItem.resultBlob,resultName(pmItem),this,pmItem.downloadUrl);
  }else{
    /* Anchor asli: biarkan browser mengunduh dari href blob-nya,
       jangan dicegat dan jangan cabut URL-nya. */
    anchorFeedback(this,itemCanShare(pmItem));
  }
});
$("pmShareBtn").addEventListener("click",function(){
  if(!pmItem)return;
  shareBlob(pmItem.resultBlob,resultName(pmItem),this);
});
$("pmOpenBtn").addEventListener("click",function(){
  if(!pmItem)return;
  openBlobFile(pmItem.resultBlob,resultName(pmItem),pmItem.downloadUrl);
});

function buildItem(item,variant){
  /* Di kartu hasil yang tampil nama file hasil (-compress);
     di antrean/proses tetap nama asli. */
  var displayName=(variant==="hasil"&&item.status==="done")
    ? resultName(item) : item.file.name;
  var li=document.createElement("li");
  li.className="file-item item-"+variant;
  li.dataset.itemId=item.id;
  var badge=badgeFor(item.file);
  var meta="";
  if(item.status==="error"){
    meta='<span class="err">'+escapeHtml(item.error)+"</span>";
  }else if(variant==="hasil"&&item.status==="done"){
    var pct=item.file.size>0?Math.round((1-item.resultBlob.size/item.file.size)*100):0;
    meta=formatBytes(item.file.size)+' &rarr; <span class="after">'+formatBytes(item.resultBlob.size)+"</span> "+
      (pct>0?'<span class="save">hemat '+pct+"%</span>":"ukuran sama");
    if(item.note)meta+="<br>"+escapeHtml(item.note);
  }else if(item.status==="processing"){
    meta=formatBytes(item.file.size)+" · "+escapeHtml(item.statusText||"Mengompres…");
  }else if(item.status==="pending"){
    meta=formatBytes(item.file.size)+" · Menunggu…";
  }else if(item.status==="done"){
    meta=formatBytes(item.file.size)+' &rarr; <span class="after">'+formatBytes(item.resultBlob.size)+"</span>";
  }else{
    meta=formatBytes(item.file.size);
  }
  if(item.big&&item.status!=="error"&&variant!=="hasil"){
    meta+='<br><span class="warn">File besar, proses bisa lama.</span>';
  }
  var previewHtml="";
  if(variant==="hasil"&&item.status==="done"){
    if(item.kind==="gambar"&&item.previewUrl&&item.origPreviewUrl){
      /* Satu foto pembanding yang bisa digeser, bukan dua thumbnail. */
      previewHtml=compareHtml(item);
    }else if(item.kind!=="gambar"&&item.previewUrl){
      previewHtml='<div class="file-preview">'+
        '<button type="button" class="preview-thumb" data-open-preview aria-label="Lihat isi '+escapeHtml(displayName)+'">'+
        '<img src="'+item.previewUrl+'" alt="Pratinjau hasil kompres '+escapeHtml(displayName)+'"><span>'+
        (item.kind==="pdf"?"Halaman pertama · ketuk untuk lihat semua halaman":
         item.kind==="word"?"Gambar pertama · ketuk untuk lihat isi dokumen":
         "Gambar slide pertama · ketuk untuk lihat isi presentasi")+
        "</span></button></div>";
    }else if(item.previewLoading){
      previewHtml='<p class="preview-note">Menyiapkan pratinjau…</p>';
    }else if(item.kind!=="gambar"){
      /* Tanpa gambar sampul pun isi dokumen tetap bisa dibuka. */
      previewHtml='<button type="button" class="btn doc-open-btn" data-open-preview '+
        'aria-label="Lihat isi '+escapeHtml(displayName)+'">Lihat isi '+
        (item.kind==="pdf"?"PDF":item.kind==="word"?"dokumen":"presentasi")+"</button>";
    }
  }
  var badgeHtml=badge.kind
    ? '<div class="file-badge" aria-hidden="true"><svg class="fmt-badge"><use href="#fmt-'+badge.kind+'"/></svg></div>'
    : '<div class="file-badge fallback" style="background:'+badge.color+'">'+escapeHtml(badge.label)+"</div>";
  if(previewHtml)li.classList.add("has-preview");
  li.innerHTML=
    badgeHtml+
    '<div class="item-info"><div class="file-name">'+escapeHtml(displayName)+"</div>"+
    '<div class="file-meta">'+meta+"</div>"+
    '<div class="progress'+(item.status==="processing"?" show":"")+'"><i style="width:'+Math.round((item.progress||0)*100)+'%"></i></div></div>'+
    (previewHtml?'<div class="item-preview">'+previewHtml+"</div>":"")+
    '<div class="file-actions"></div>';
  li.querySelectorAll("[data-open-preview]").forEach(function(btn){
    btn.addEventListener("click",function(){openPreview(item);});
  });
  var compareFrame=li.querySelector("[data-compare]");
  if(compareFrame){
    initCompare(compareFrame,item);
    compareFrame.addEventListener("dblclick",function(){openPreview(item);});
  }
  var actions=li.querySelector(".file-actions");
  if(item.status==="processing"){
    var sp=document.createElement("span");sp.className="spinner";sp.setAttribute("aria-label","Sedang diproses");
    actions.appendChild(sp);
  }
  if(variant==="hasil"&&item.status==="done"){
    /* Tombol simpan utama. Di luar bingkai ini anchor unduh asli
       (href blob + download). Di dalam bingkai unduhan anchor
       diblokir Chrome, jadi kliknya dialihkan ke lembar bagikan
       dan labelnya jujur: "Simpan file". */
    ensureDownloadUrl(item);
    var shareRoute=itemShareRoute(item);
    var dl=document.createElement("a");
    dl.className="btn solid btn-download";
    dl.href=item.downloadUrl;
    dl.setAttribute("download",resultName(item));
    dl.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11m0 0 4.5-4.5M12 15 7.5 10.5M4 19h16"/></svg>'+(shareRoute?"Simpan file":"Unduh");
    dl.setAttribute("aria-label",(shareRoute?"Simpan hasil ":"Unduh hasil ")+displayName+" ("+formatBytes(item.resultBlob.size)+")");
    dl.addEventListener("click",function(ev){
      if(shareRoute){
        ev.preventDefault();
        saveBlob(item.resultBlob,resultName(item),dl,item.downloadUrl);
      }else{
        /* Klik pengguna pada anchor asli; URL blob tidak dicabut. */
        anchorFeedback(dl,itemCanShare(item));
      }
    });
    actions.appendChild(dl);
    /* Cadangan kedua yang jelas bila unduhan Chrome gagal:
       simpan lewat lembar bagikan Android. */
    if(!shareRoute&&itemCanShare(item)){
      var shareBtn=document.createElement("button");
      shareBtn.type="button";
      shareBtn.className="btn btn-open-file btn-share-file";
      shareBtn.textContent="Simpan / Bagikan";
      shareBtn.setAttribute("aria-label","Simpan atau bagikan hasil "+displayName+" lewat lembar bagikan");
      shareBtn.addEventListener("click",function(){
        shareBlob(item.resultBlob,resultName(item),shareBtn);
      });
      actions.appendChild(shareBtn);
    }
    /* Cadangan kecil: buka blob di tab baru, simpan manual. */
    var openBtn=document.createElement("button");
    openBtn.type="button";
    openBtn.className="btn btn-open-file";
    openBtn.textContent="Buka file";
    openBtn.setAttribute("aria-label","Buka hasil "+displayName+" di tab baru untuk disimpan manual");
    openBtn.addEventListener("click",function(){
      openBlobFile(item.resultBlob,resultName(item),item.downloadUrl);
    });
    actions.appendChild(openBtn);
  }
  if(variant==="antrean"&&!state.processing){
    var rm=document.createElement("button");
    rm.type="button";rm.className="remove-btn";
    rm.setAttribute("aria-label","Hapus "+item.file.name+" dari daftar");
    rm.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
    (function(it){rm.addEventListener("click",function(){
      cleanupPreview(it);
      state.items=state.items.filter(function(x){return x.id!==it.id;});
      render();
      /* Batas maksimal target mengikuti antrean terbaru. */
      validateTargetAgainstQueue(false);
    });})(item);
    actions.appendChild(rm);
  }
  return li;
}
function fillList(id,items,variant){
  var el=$(id);if(!el)return;
  el.innerHTML="";
  items.forEach(function(item){el.appendChild(buildItem(item,variant));});
}
var lastRenderAt=0,renderQueued=false;
var previewObserver=null,previewObserved=[];
function observePreviewCards(){
  if(previewObserver){
    previewObserved.forEach(function(el){previewObserver.unobserve(el);});
  }
  previewObserved=[];
  var cards=document.querySelectorAll("#resultList .file-item[data-item-id]");
  cards.forEach(function(card){
    var item=state.items.filter(function(i){
      return String(i.id)===card.dataset.itemId;
    })[0];
    if(!item||!item.previewPending)return;
    if(!("IntersectionObserver" in window)){
      makePreview(item,true);
      return;
    }
    if(!previewObserver){
      previewObserver=new IntersectionObserver(function(entries){
        entries.forEach(function(entry){
          if(!entry.isIntersecting)return;
          previewObserver.unobserve(entry.target);
          var it=state.items.filter(function(i){
            return String(i.id)===entry.target.dataset.itemId;
          })[0];
          if(it&&it.previewPending)makePreview(it,true);
        });
      },{rootMargin:"280px"});
    }
    previewObserver.observe(card);
    previewObserved.push(card);
  });
}
/* Render progres dibatasi ~8x/detik: render() membangun ulang
   daftar file, jadi memanggilnya tiap halaman PDF/gambar hanya
   membuang CPU dan membuat UI tersendat di HP kelas bawah. */
function renderSoon(){
  var now=Date.now();
  if(now-lastRenderAt>=120){render();return;}
  if(renderQueued)return;
  renderQueued=true;
  setTimeout(function(){
    renderQueued=false;render();
  },120-(now-lastRenderAt));
}
function render(){
  lastRenderAt=Date.now();
  var items=state.items;
  var done=items.filter(function(i){return i.status==="done";});
  var queued=items.filter(function(i){return i.status==="queued"&&i.kind;});
  /* antrean + mode, satu layar */
  fillList("queueList",items,"antrean");
  $("queueEmpty").hidden=items.length>0;
  $("queueMeta").textContent=items.length
    ? items.length+" file · "+formatBytes(items.reduce(function(t,i){return t+i.file.size;},0))
    : "";
  $("clearBtn").hidden=!items.length;
  $("queueModeWrap").hidden=!items.length;
  $("startBtn").disabled=state.processing||!items.some(function(i){return i.kind;});
  $("startBtn").style.opacity=$("startBtn").disabled?".45":"";
  /* proses */
  var runItems=items.filter(function(i){return state.runItemIds.indexOf(i.id)>=0;});
  fillList("processList",runItems.length?runItems:items,"proses");
  var total=runItems.length||1,frac=0,current=null;
  runItems.forEach(function(i){
    if(i.status==="done"||i.status==="error")frac+=1;
    else if(i.status==="processing"){frac+=Math.max(0.04,i.progress||0);current=i;}
    else if(i.status==="pending"&&!current)current=i;
  });
  var pctAll=Math.round(Math.min(1,frac/total)*100);
  $("ringPct").textContent=pctAll+"%";
  $("ringFg").style.strokeDashoffset=String(540.4*(1-Math.min(1,frac/total)));
  $("processFile").textContent=current?current.file.name:"";
  /* hasil */
  fillList("resultList",items.filter(function(i){
    return (i.status==="done"||i.status==="error")&&
      (!state.runItemIds.length||state.runItemIds.indexOf(i.id)>=0);
  }),"hasil");
  var before=done.reduce(function(t,i){return t+i.file.size;},0);
  var after=done.reduce(function(t,i){return t+i.resultBlob.size;},0);
  var pct=before>0?Math.round((1-after/before)*100):0;
  $("resultSummary").innerHTML=done.length
    ? '<span class="check"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 13 4 4L19 7"/></svg></span>'+
      "<span>Selesai! "+formatBytes(before)+" &rarr; "+formatBytes(after)+"</span>"+
      (pct>0?'<span class="save-badge">Hemat '+pct+"%</span>":"")+
      (state.settingsDirty
        ?'<span class="dirty-note">Pengaturan berubah sejak hasil ini dibuat. Kompres ulang untuk hasil baru.</span>'
        :"")
    : "<span>Tidak ada hasil.</span>";
  syncZipButtons(done);
  /* Petunjuk simpan hanya di dalam bingkai, tempat unduhan
     langsung diblokir dan tombolnya berubah jadi Simpan file. */
  var hint=$("saveHint");
  if(done.length&&IN_FRAME){
    hint.hidden=false;
    hint.textContent=shareSupported()
      ? "Ketuk Simpan file, lalu pilih Simpan ke perangkat, Files, atau Galeri di lembar bagikan."
      : "Kalau Unduh tidak jalan di sini, ketuk Buka file lalu simpan manual dari tab baru.";
  }else if(done.length&&shareSupported()){
    hint.hidden=false;
    hint.textContent="Kalau unduhan Chrome gagal (Kesalahan jaringan), ketuk Simpan / Bagikan di file-nya untuk menyimpan lewat lembar bagikan.";
  }else{
    hint.hidden=true;
  }
  observePreviewCards();
}

function escapeHtml(s){
  return String(s==null?"":s).replace(/[&<>"']/g,function(c){
    return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];
  });
}

function processItem(item,runId){
  var set=settings();
  item.status="processing";item.progress=0;item.runId=runId;
  item.statusText="Mengompres…";
  render();
  var onProgress=function(p){
    if(runId!==state.runId)return;
    item.progress=Math.min(1,p);renderSoon();
  };
  var onStatus=function(text){
    if(runId!==state.runId)return;
    item.statusText=text;renderSoon();
  };
  var job=ensureLibsFor(item.kind,set.mode).then(function(){
    checkCancel();
    if(item.kind==="gambar"){
      return compressImage(item.file,extOf(item.file.name),set,{}).then(function(res){
        return {blob:res.blob,ext:res.ext,note:res.note};
      });
    }else if(item.kind==="pdf"){
      return compressPdf(item.file,set,onProgress,onStatus);
    }
    return compressOffice(item.file,set,onProgress,onStatus);
  });
  return job.then(function(res){
    if(runId!==state.runId){if(item.runId===runId){item.status="queued";item.progress=0;}return;}
    item.status="done";item.resultBlob=res.blob;item.resultExt=res.ext;item.note=res.note||"";
    item.progress=1;
  }).catch(function(err){
    if(runId!==state.runId||(err&&err.cancelled)){
      if(item.runId===runId){item.status="queued";item.progress=0;}
      return;
    }
    item.status="error";
    item.error=(err&&err.message)?err.message:"Gagal mengompres file ini.";
  }).then(function(){
    render();
    if(runId===state.runId&&item.status==="done")makePreview(item);
  });
}
/* Konkurensi dibatasi kemampuan perangkat: gambar boleh paralel
   sebanyak worker (1 di HP kelas bawah, 2–3 di perangkat kuat),
   PDF/Word/PPT selalu eksklusif supaya RAM tidak meledak. */
var activeJobs=0,activeHeavy=0;
function processQueue(runId){
  if(runId!==state.runId)return;
  var pending=state.items.filter(function(i){
    return i.status==="pending"&&state.runItemIds.indexOf(i.id)>=0;
  });
  if(!pending.length&&activeJobs===0){
    state.processing=false;
    render();
    go("hasil");
    return;
  }
  state.processing=true;
  var limit=workerPoolSize();
  pending.forEach(function(item){
    if(activeJobs>=limit)return;
    var heavy=item.kind!=="gambar";
    if(heavy&&activeJobs>0)return;
    if(!heavy&&activeHeavy>0)return;
    activeJobs++;
    if(heavy)activeHeavy++;
    processItem(item,runId).then(function(){
      if(runId!==state.runId)return; /* sudah dibatalkan, penghitung direset */
      activeJobs--;
      if(heavy)activeHeavy--;
      processQueue(runId);
    });
  });
  render();
}
function startProcess(){
  if(state.processing)return;
  var sniffing=state.items.filter(function(i){return i.sniffing;});
  if(sniffing.length){
    Promise.all(sniffing.map(function(i){return i.sniffPromise;}))
      .then(function(){startProcess();});
    return;
  }
  if(state.mode==="kustom"){
    /* Angka di kolom langsung berlaku; periksa sekali lagi di sini
       supaya kompres tidak pernah jalan dengan target di atas asli. */
    var rawTarget=parseFloat($("targetInput").value);
    if(rawTarget>0&&!commitTargetFromInput())return;
    if(!(state.targetBytes>0)){
      toast("Isi target ukuran dulu, mis. 2 MB. Angka langsung berlaku.");
      $("kustomPanel").scrollIntoView({behavior:"smooth",block:"center"});
      setTimeout(function(){$("targetInput").focus();},350);
      return;
    }
    if(!validateTargetAgainstQueue(true))return;
  }
  /* Semua file valid diproses ulang dengan pengaturan yang sama,
     supaya hasil lama tidak tercampur hasil baru. */
  var targets=state.items.filter(function(i){
    return i.kind&&(i.status==="queued"||i.status==="done"||i.status==="error");
  });
  if(!targets.length)return;
  state.runId++;
  var runId=state.runId;
  activeRun={id:runId,cancelled:false,pdfTask:null,renderTask:null};
  state.runItemIds=targets.map(function(i){return i.id;});
  targets.forEach(function(i){
    cleanupPreview(i);
    i.status="pending";i.progress=0;i.resultBlob=null;i.note="";i.error="";
  });
  state.settingsDirty=false;
  state.processing=true;
  activeJobs=0;activeHeavy=0;
  render();
  go("proses");
  processQueue(runId);
}
function cancelProcess(){
  /* Pembatalan sungguhan: mesin memeriksa bendera ini di tiap langkah
     (tiap halaman PDF, tiap gambar Office, tiap percobaan kualitas),
     dan tugas render/unduh PDF yang sedang jalan dihentikan. */
  if(activeRun){
    activeRun.cancelled=true;
    try{if(activeRun.renderTask)activeRun.renderTask.cancel();}catch(e){}
    try{if(activeRun.pdfTask)activeRun.pdfTask.destroy();}catch(e){}
  }
  state.runId++;
  state.processing=false;
  activeJobs=0;activeHeavy=0;
  resetImageWorkers();
  state.items.forEach(function(i){
    if(i.status==="pending"||i.status==="processing"){i.status="queued";i.progress=0;}
  });
  render();
  go("antrean");
  toast("Dibatalkan.");
}
function addFiles(fileArr){
  var files=Array.prototype.slice.call(fileArr);
  var rejected=0,added=0;
  var dariLanding=state.screen==="pilih";
  /* Nama dan ukuran tampil SEKETIKA: item masuk antrean dan layar
     berpindah sekarang juga, pemeriksaan isi file (sniff) jalan
     di latar belakang dan memperbarui item bila tidak cocok. */
  files.forEach(function(file){
    var kind=kindOf(file);
    /* Pengaman kedua, dan yang sesungguhnya menentukan: di mode fokus,
       apa pun yang bukan jenis fokus ditolak, termasuk format yang sama
       sekali tidak didukung (video, audio, dan lain-lain) yang lolos dari
       pemilih file HP. File yang ditolak tidak pernah masuk antrean proses. */
    var fokusSalah=state.tool!=="semua"&&kind!==state.tool;
    var item={
      id:nextId++,file:file,kind:fokusSalah?null:kind,
      big:file.size>50*1024*1024,
      status:(kind&&!fokusSalah)?"queued":"error",
      progress:0,resultBlob:null,resultExt:extOf(file.name),note:"",error:"",
      previewUrl:null,origPreviewUrl:null,downloadUrl:null,comparePos:50,
      previewLoading:false,previewNone:false,previewError:"",
      sniffing:false,sniffPromise:null
    };
    if(state.items.length>=LIMITS.batchFiles){
      rejected++;
      toast("Maksimal "+LIMITS.batchFiles+" file dalam antrean.");
      return;
    }
    if(fokusSalah){
      rejected++;
      item.error="Ditolak, hanya "+TOOL_FORMAT[state.tool]+".";
    }else if(!kind){
      rejected++;
      var e=extOf(file.name);
      item.error=(e==="doc"||e==="ppt")
        ?"Simpan ulang sebagai ."+e+"x dulu."
        :"Format tidak didukung.";
    }else if(file.size===0){
      rejected++;item.kind=null;item.status="error";
      item.error="File kosong.";
    }else if(file.size>LIMITS.fileBytes){
      rejected++;item.kind=null;item.status="error";
      item.error="Melebihi batas "+formatBytes(LIMITS.fileBytes)+" per file.";
    }
    state.items.push(item);added++;
    if(item.status!=="error"){
      item.sniffing=true;
      item.sniffPromise=sniffMatches(file,kind).then(function(ok){
        item.sniffing=false;
        if(!ok&&item.status==="queued"){
          item.kind=null;item.status="error";
          item.error="Isi file tidak cocok dengan ekstensinya.";
          toast("1 file ditolak: isi tidak cocok dengan ekstensinya.");
          render();
          validateTargetAgainstQueue(false);
        }
      }).catch(function(){item.sniffing=false;});
    }
  });
  if(added){
    if(dariLanding)setMode("otomatis"); /* default setelah upload */
    if(state.items.some(function(i){return i.status==="done";})){
      state.settingsDirty=true;
    }
    render();
    go("antrean");
    /* File baru bisa lebih kecil dari target yang sudah aktif. */
    validateTargetAgainstQueue(state.mode==="kustom");
  }
  if(rejected){
    toast(rejected+" file ditolak.");
  }
  return Promise.resolve();
}

/* Tombol Pilih File memicu klik pada input statis yang sesuai mode fokus
   saat itu. Accept tiap input sudah tetap sejak halaman dimuat dan tidak
   pernah diubah di sini. Nilai input dikosongkan sebelum klik supaya file
   yang sama bisa dipilih lagi; itu tidak menyentuh accept. Klik dilakukan
   sinkron di dalam gestur ketukan, syarat pemilih file di Android. */
Object.keys(FILE_INPUT).forEach(function(tool){
  var input=$(FILE_INPUT[tool]);
  if(!input)return;
  input.addEventListener("click",function(ev){ev.stopPropagation();});
  input.addEventListener("change",function(){
    if(input.files&&input.files.length)addFiles(input.files);
    input.value="";
  });
});
function openPicker(){
  var input=$(FILE_INPUT[state.tool]||FILE_INPUT.semua);
  if(!input)return;
  input.value="";
  input.click();
}
$("pickBtn").addEventListener("click",function(ev){
  ev.stopPropagation();openPicker();
});

dropZone.addEventListener("click",function(){openPicker();});
dropZone.addEventListener("keydown",function(ev){
  if(ev.key==="Enter"||ev.key===" "){ev.preventDefault();openPicker();}
});
["dragenter","dragover"].forEach(function(evName){
  dropZone.addEventListener(evName,function(ev){
    ev.preventDefault();dropZone.classList.add("drag");
  });
});
["dragleave","drop"].forEach(function(evName){
  dropZone.addEventListener(evName,function(ev){
    ev.preventDefault();dropZone.classList.remove("drag");
  });
});
dropZone.addEventListener("drop",function(ev){
  var files=ev.dataTransfer&&ev.dataTransfer.files;
  if(files&&files.length)addFiles(files);
});
["dragover","drop"].forEach(function(evName){
  window.addEventListener(evName,function(ev){ev.preventDefault();});
});

$("startBtn").addEventListener("click",startProcess);
$("addBtn").addEventListener("click",function(){openPicker();});
$("emptyPickBtn").addEventListener("click",function(){openPicker();});
$("cancelBtn").addEventListener("click",cancelProcess);
$("editModeBtn").addEventListener("click",function(){go("antrean");});
$("againBtn").addEventListener("click",function(){
  state.items.forEach(cleanupPreview);
  state.items=[];state.settingsDirty=false;state.runItemIds=[];
  clearTarget();
  $("targetInput").value="";updateTargetUI();setMode("otomatis");
  render();go("pilih");
});
$("clearBtn").addEventListener("click",function(){
  state.items.forEach(cleanupPreview);
  state.items=[];state.settingsDirty=false;render();
  validateTargetAgainstQueue(false);
});
document.querySelectorAll("[data-back]").forEach(function(b){
  b.addEventListener("click",function(){go(b.getAttribute("data-back"));});
});
function navScroll(id){
  function doScroll(){
    var el=$(id);
    if(el)el.scrollIntoView({behavior:"smooth",block:"start"});
  }
  if(state.screen!=="pilih"){
    go("pilih");
    setTimeout(doScroll,60);
  }else{
    doScroll();
  }
}
$("caraBtn").addEventListener("click",function(){navScroll("cara-kerja");});
$("helpBtn").addEventListener("click",function(){navScroll("bantuan");});
$("logoLink").addEventListener("click",function(ev){
  ev.preventDefault();
  go("pilih");
  window.scrollTo({top:0,behavior:"smooth"});
});
$("zipBtn").addEventListener("click",function(ev){
  var done=state.items.filter(function(i){return i.status==="done";});
  if(done.length<1){ev.preventDefault();return;}
  var btn=this;
  if(zipReadyFor(done)){
    if(IN_FRAME&&zipCanShare(done)){
      /* Di dalam bingkai unduhan anchor diblokir; lembar bagikan
         dibuka sinkron selagi aktivasi klik masih berlaku. */
      ev.preventDefault();
      shareBlob(zipCache.blob,ZIP_RESULT_NAME,btn);
    }else{
      /* Anchor asli href blob + download: biarkan browser yang
         mengunduh, URL ZIP tidak dicabut saat diklik. */
      anchorFeedback(btn,zipCanShare(done));
    }
    return;
  }
  /* ZIP belum siap (total hasil besar, tidak disiapkan di latar
     belakang): ketukan ini menyiapkannya, lalu anchor-nya jadi
     siap diklik sungguhan. Jangan unduh programatis setelah
     async, itu jalur yang rapuh di Chrome Android. */
  ev.preventDefault();
  if(zipBtnBusy)return;
  zipBtnBusy=true;
  btn.setAttribute("aria-disabled","true");
  btn.textContent="Menyiapkan ZIP…";
  prepareZip(done).then(function(){
    zipBtnBusy=false;
    btn.removeAttribute("aria-disabled");
    delete btn.dataset.saveOriginal;
    syncZipButtons(state.items.filter(function(i){return i.status==="done";}));
    toast("ZIP siap. Ketuk Unduh ZIP sekali lagi untuk mengunduhnya.");
  }).catch(function(){
    zipBtnBusy=false;
    btn.removeAttribute("aria-disabled");
    syncZipButtons(state.items.filter(function(i){return i.status==="done";}));
    toast("Gagal membuat ZIP.");
  });
});
$("zipShareBtn").addEventListener("click",function(){
  var done=state.items.filter(function(i){return i.status==="done";});
  if(!zipReadyFor(done))return;
  shareBlob(zipCache.blob,ZIP_RESULT_NAME,this);
});
$("openZipBtn").addEventListener("click",function(){
  var done=state.items.filter(function(i){return i.status==="done";});
  if(done.length<1)return;
  var btn=this;
  if(zipReadyFor(done)){
    openBlobFile(zipCache.blob,ZIP_RESULT_NAME,zipCache.url);
    return;
  }
  btn.disabled=true;
  btn.textContent="Menyiapkan ZIP…";
  prepareZip(done).then(function(blob){
    btn.disabled=false;
    btn.textContent="Buka ZIP";
    syncZipButtons(state.items.filter(function(i){return i.status==="done";}));
    openBlobFile(blob,ZIP_RESULT_NAME,zipCache.url,"Buka ZIP");
  }).catch(function(){
    btn.disabled=false;
    btn.textContent="Buka ZIP";
    toast("Gagal membuat ZIP.");
  });
});

/* ================= navigasi layar =================
   Landing (pilih) -> antrean+mode -> proses -> hasil.
   Blok mode yang sama dipakai di landing dan di layar antrean:
   elemennya dipindah, jadi pilihan mode/target tidak hilang. */
var SCREENS=["pilih","antrean","proses","hasil"];
function screenFromHash(){
  var h=(location.hash||"").replace(/^#\/?/,"");
  if(h==="kompres")h="antrean"; /* tautan lama */
  return SCREENS.indexOf(h)>=0?h:"pilih";
}
function guardScreen(name){
  var hasItems=state.items.length>0;
  var hasDone=state.items.some(function(i){return i.status==="done"||i.status==="error";});
  if(name==="antrean")return name;
  if(name==="proses")return state.processing?name:(hasDone?"hasil":hasItems?"antrean":"pilih");
  if(name==="hasil")return state.processing?"proses":(hasDone?name:hasItems?"antrean":"pilih");
  return "pilih";
}
function placeModeBlock(name){
  var block=$("modeBlock");
  var slot=name==="antrean"?$("modeSlotQueue"):$("modeSlotLanding");
  if(block&&slot&&block.parentNode!==slot)slot.appendChild(block);
}
function showScreen(name){
  name=guardScreen(name);
  state.screen=name;
  placeModeBlock(name);
  SCREENS.forEach(function(n){
    $("screen-"+n).classList.toggle("active",n===name);
  });
  window.scrollTo(0,0);
  render();
}
function go(name){
  var target=name==="pilih"?"#/":"#/"+name;
  if(location.hash===target){showScreen(name);return;}
  location.hash=target;
}
window.addEventListener("hashchange",function(){showScreen(screenFromHash());});


/* ================= playground: coba lihat bedanya =================
   Contoh ilustrasi tiga skenario. Gambar pembanding geser di atas,
   di bawahnya grafik hemat: batang Asli lawan Hasil proporsional
   nyata (tinggi hasil = persen dari tinggi asli) yang tumbuh dari
   alasnya saat masuk viewport dan saat tab diganti, angka MB dan
   persen hemat ikut menghitung naik. Hanya transform/opacity.
   Teks dokumen tidak diburamkan; hanya detail foto yang berubah
   di sisi sesudah. */
var PG_DATA={
  skripsi:{before:"8 MB",after:"2 MB",beforeN:8,afterN:2,pct:25,hemat:75,kind:"doc"},
  foto:{before:"9 MB",after:"2,7 MB",beforeN:9,afterN:2.7,pct:30,hemat:70,kind:"photo"},
  deck:{before:"15 MB",after:"6 MB",beforeN:15,afterN:6,pct:40,hemat:60,kind:"deck"}
};
var pgReduced=window.matchMedia("(prefers-reduced-motion: reduce)");
var pgKey="skripsi",pgRaf=0,pgInView=false,pgPending=true,pgHeights={before:210,after:52};
function pgClamp(v){return v<0?0:v>1?1:v;}
function pgEaseOutCubic(t){return 1-Math.pow(1-t,3);}
function pgEaseOutBack(t){
  var s=1.35,u=t-1;
  return 1+(s+1)*u*u*u+s*u*u;
}
function pgFmt(v,target){
  var dec=(target%1!==0)?1:0;
  return v.toFixed(dec).replace(".",",")+" MB";
}
function pgMeasure(){
  var slots=document.querySelectorAll(".pg-slot");
  if(slots.length===2){
    pgHeights.before=slots[0].offsetHeight||pgHeights.before;
    pgHeights.after=slots[1].offsetHeight||pgHeights.after;
  }
}
/* Lukis grafik pada waktu t (ms). Batang Asli tumbuh lebih dulu,
   Hasil menyusul 150ms kemudian; angka menempel di ujung batang,
   stiker hemat ikut naik lalu memantul kecil di akhir. */
function pgPaint(d,t){
  var pb=pgClamp(t/750),pa=pgClamp((t-150)/750);
  var sb=pgEaseOutBack(pb),sa=pgEaseOutBack(pa);
  $("pgBeforeBar").style.transform="scaleY("+Math.max(sb,0)+")";
  $("pgAfterBar").style.transform="scaleY("+Math.max(sa,0)+")";
  var bSize=$("pgBeforeSize"),aSize=$("pgAfterSize"),sticker=$("pgSticker");
  bSize.style.transform="translateY("+((1-sb)*Math.max(pgHeights.before-38,0))+"px)";
  aSize.style.transform="translateY("+((1-sa)*Math.max(pgHeights.after-38,0))+"px)";
  bSize.style.opacity=String(pgClamp(t/140));
  aSize.style.opacity=String(pgClamp((t-150)/140));
  bSize.textContent=pgFmt(d.beforeN*pgEaseOutCubic(pb),d.beforeN);
  aSize.textContent=pgFmt(d.afterN*pgEaseOutCubic(pa),d.afterN);
  var pop=pgClamp((t-520)/380);
  var ride=(1-Math.min(sa,1))*pgHeights.after;
  sticker.style.opacity=String(pgClamp(t/200));
  sticker.style.transform="translateY("+ride+"px) rotate(-4deg) scale("+(0.55+0.45*pgEaseOutBack(pop))+")";
  sticker.textContent="-"+Math.round(d.hemat*pgEaseOutCubic(pa))+"% HEMAT!";
}
function pgFinal(d){
  if(pgRaf)cancelAnimationFrame(pgRaf);
  pgRaf=0;pgPending=false;
  $("pgBars").classList.remove("growing");
  ["pgBeforeBar","pgAfterBar","pgBeforeSize","pgAfterSize","pgSticker"].forEach(function(id){
    $(id).style.transform="";$(id).style.opacity="";
  });
  $("pgBeforeSize").textContent=d.before;
  $("pgAfterSize").textContent=d.after;
  $("pgSticker").textContent="-"+d.hemat+"% HEMAT!";
}
function pgCollapse(d){
  if(pgRaf)cancelAnimationFrame(pgRaf);
  pgRaf=0;
  $("pgBars").classList.remove("growing");
  pgMeasure();pgPaint(d,0);
}
function pgAnimate(){
  var d=PG_DATA[pgKey];
  if(pgReduced.matches){pgFinal(d);return;}
  if(pgRaf)cancelAnimationFrame(pgRaf);
  pgPending=false;
  pgMeasure();
  $("pgBars").classList.add("growing");
  var start=null;
  function frame(now){
    if(start===null)start=now;
    var t=now-start;
    if(t>=920){pgFinal(d);return;}
    pgPaint(d,t);
    pgRaf=requestAnimationFrame(frame);
  }
  pgPaint(d,0);
  pgRaf=requestAnimationFrame(frame);
}
/* Gambar playground dimuat dari assets/img/ agar tidak membebani JS awal. */
function pgContent(kind){
  if(kind==="photo"){
    return '<img class="pg-photo-img" src="assets/img/pantai.jpg" loading="lazy" decoding="async" alt="Foto pantai dari atas: laut toska, pasir putih, dan deretan pohon kelapa">'
      +'<p class="pg-caption">IMG_2041.jpg · 4032 × 3024 · pantai dari atas</p>';
  }
  if(kind==="deck"){
    return '<p class="pg-kicker">Deck presentasi · 16:9</p>'
      +'<h4 class="pg-title">Rencana Kuartal Ini</h4>'
      +'<div class="pg-deck-grid"><div class="pg-chart" aria-hidden="true">'
      +'<i style="height:38%"></i><i style="height:55%"></i><i style="height:47%"></i>'
      +'<i style="height:72%"></i><i style="height:88%"></i></div>'
      +'<img class="pg-deck-photo" src="assets/img/perpus.jpg" loading="lazy" decoding="async" alt="" style="object-position:78% center"></div>'
      +'<p class="pg-caption">Target naik bertahap, fokus di tiga kota pertama.</p>';
  }
  return '<p class="pg-kicker">Skripsi · Bab 3</p>'
    +'<h4 class="pg-title">Metode Penelitian</h4>'
    +'<p class="pg-text">Pendekatan deskriptif, data 120 responden dibandingkan antar kelompok.</p>'
    +'<img class="pg-doc-photo" src="assets/img/perpus.jpg" loading="lazy" decoding="async" alt="">'
    +'<div class="pg-doc-meta"><span>120 responden</span><span>3 kelompok</span><span>Tabel 3.1</span></div>';
}
function setPlayground(key){
  var d=PG_DATA[key];if(!d)return;
  pgKey=key;
  document.querySelectorAll(".pg-tab").forEach(function(t){
    t.setAttribute("aria-pressed",t.dataset.pg===key?"true":"false");
  });
  $("pgBars").style.setProperty("--pct",String(d.pct/100));
  $("splitBeforeLabel").textContent="Sebelum: "+d.before;
  $("splitAfterLabel").textContent="Sesudah: "+d.after;
  $("pgSummary").textContent="Ukuran asli "+d.before+", hasil "+d.after+", hemat "+d.hemat+" persen.";
  var html=pgContent(d.kind);
  $("splitBefore").innerHTML=html;
  $("splitAfter").innerHTML=html;
  /* Grafik beranimasi sekarang bila sedang terlihat; bila masih di
     bawah lipatan, tunggu sampai masuk viewport. Reduced motion
     langsung tampil final. */
  if(pgReduced.matches)pgFinal(d);
  else if(pgInView)pgAnimate();
  else{pgPending=true;pgCollapse(d);}
}
document.querySelectorAll(".pg-tab").forEach(function(t){
  t.addEventListener("click",function(){setPlayground(t.dataset.pg);});
});
(function(){
  var box=$("splitBox"),range=$("splitRange");
  if(!box||!range)return;
  function paint(){box.style.setProperty("--split",range.value+"%");}
  range.addEventListener("input",paint);paint();
})();
if(!("IntersectionObserver" in window))pgInView=true;
setPlayground("skripsi");
if("IntersectionObserver" in window){
  new IntersectionObserver(function(entries){
    entries.forEach(function(entry){
      if(entry.intersectionRatio>=0.2){
        pgInView=true;
        if(pgPending)pgAnimate();
      }else if(entry.intersectionRatio===0){
        pgInView=false;
        /* Keluar layar sepenuhnya: siapkan pertumbuhan berikutnya. */
        if(!pgRaf&&!pgReduced.matches){pgPending=true;pgCollapse(PG_DATA[pgKey]);}
      }
    });
  },{threshold:[0,0.2]}).observe($("pgBars"));
}
if(pgReduced.addEventListener){
  pgReduced.addEventListener("change",function(){
    if(pgReduced.matches)pgFinal(PG_DATA[pgKey]);
  });
}
window.addEventListener("resize",function(){
  if(pgPending&&!pgReduced.matches)pgCollapse(PG_DATA[pgKey]);
});

/* Kartu mode di landing mengatur mode yang sama dengan pill toggle. */
document.querySelectorAll(".mode-card").forEach(function(c){
  c.addEventListener("click",function(){
    setMode(c.dataset.mode);
    if(c.dataset.mode==="kustom"){
      setTimeout(function(){$("kustomPanel").scrollIntoView({behavior:"smooth",block:"nearest"});},60);
    }
  });
});

/* ================= menu mobile & tautan footer ================= */
var burgerBtn=$("burgerBtn"),mobileMenu=$("mobileMenu");
function closeMobile(){
  mobileMenu.classList.remove("open");
  burgerBtn.setAttribute("aria-expanded","false");
}
burgerBtn.addEventListener("click",function(ev){
  ev.stopPropagation();
  var open=mobileMenu.classList.toggle("open");
  burgerBtn.setAttribute("aria-expanded",open?"true":"false");
});
document.addEventListener("click",function(ev){
  if(!mobileMenu.contains(ev.target))closeMobile();
});
mobileMenu.querySelectorAll("button[data-tool]").forEach(function(b){
  b.addEventListener("click",function(){setTool(b.dataset.tool);closeMobile();});
});
$("caraBtnMobile").addEventListener("click",function(){closeMobile();navScroll("cara-kerja");});
$("helpBtnMobile").addEventListener("click",function(){closeMobile();navScroll("bantuan");});
var INFO_TEXT={
  privasi:{title:"Privasi",body:"Semua proses kompres berjalan di browser perangkatmu sendiri. File tidak pernah dikirim, disimpan, atau dilihat server mana pun. Metadata lokasi dan penulis juga dibersihkan dari hasil kompres."},
  kontak:{title:"Kontak",body:"KecilkanFile dibuat oleh Muso.Id di Indonesia. Ada masukan atau nemu bug? Sampaikan lewat kanal Muso.Id yang kamu kenal, sebutkan format file dan mode yang dipakai supaya gampang ditelusuri."}
};
function openInfo(key){
  var info=INFO_TEXT[key];if(!info)return;
  $("infoTitle").textContent=info.title;
  $("infoBody").textContent=info.body;
  $("infoModal").hidden=false;
  $("infoCloseBtn").focus();
}
function closeInfo(){$("infoModal").hidden=true;}
$("topBtn").addEventListener("click",function(){
  window.scrollTo({top:0,behavior:"smooth"});
});
$("privasiLink").addEventListener("click",function(){openInfo("privasi");});
$("kontakLink").addEventListener("click",function(){openInfo("kontak");});
$("semuaAlatLink").addEventListener("click",function(){
  go("pilih");
  window.scrollTo({top:0,behavior:"smooth"});
  setTimeout(function(){
    if(window.innerWidth<=760){
      mobileMenu.classList.add("open");
      burgerBtn.setAttribute("aria-expanded","true");
    }else{
      toolsMenu.classList.add("open");
      toolsBtn.setAttribute("aria-expanded","true");
    }
  },80);
});
$("infoCloseBtn").addEventListener("click",closeInfo);
$("infoModal").addEventListener("click",function(ev){if(ev.target===this)closeInfo();});
document.addEventListener("keydown",function(ev){
  if(ev.key==="Escape"){closeInfo();closeMobile();}
});

showScreen(screenFromHash());
})();

/* ============================================================
   KecilkanFile — modul gerak landing page (micro-animation).
   Terpisah dari logika kompres: hanya mengatur kelas CSS pada
   karakter file (cerita pembuka Kegedean -> Squish -> Mungil 1x
   setelah splash, lalu idle), reveal section, dan kontrol jeda
   teks berjalan. Tanpa library eksternal.

   Sistem idle: tiap karakter punya dua jadwal independen
   (kedip + aksi khas) memakai setTimeout rekursif dengan jeda
   acak, jadi gerakan tidak serempak dan tidak monoton. Idle
   pause otomatis saat upload card keluar viewport, tab tidak
   aktif, atau pengguna pindah ke layar kompresi; resume lagi
   tanpa refresh saat kembali. Satu timer per jadwal per
   karakter (selalu dibersihkan sebelum dipasang lagi), jadi
   tidak ada timer ganda walau scroll bolak-balik berkali-kali.
   ============================================================ */
(function(){
"use strict";
var zone=document.getElementById("dropZone");
var icons=document.getElementById("fileIcons");
var screen=document.getElementById("screen-pilih");
if(!zone||!icons||!screen)return;
var chars=Array.prototype.slice.call(icons.querySelectorAll(".char"));
var reduced=window.matchMedia("(prefers-reduced-motion: reduce)");
var splash=document.documentElement.classList.contains("kf-intro");
/* Cerita pembuka Kegedean -> Squish -> Mungil (3,0 detik, CSS murni).
   Idle & sapaan ditahan sampai cerita selesai (storyDone) supaya
   ekspresi panik/meringis tidak ditimpa kedip/aksi. Reduced-motion:
   cerita tidak pernah dipasang, karakter langsung Mungil tenang. */
var storyDone=reduced.matches;
var storyTimer=null,settleTimer=null,greetTimer=null;

function rand(min,max){return min+Math.random()*(max-min);}

/* Nyalakan kelas sesaat lalu matikan; timer per kelas supaya
   pemanggilan ulang tidak menumpuk. */
function pulse(char,cls,dur){
  char.classList.add(cls);
  clearTimeout(char._t[cls]);
  char._t[cls]=setTimeout(function(){char.classList.remove(cls);},dur);
}
function glance(char,dir,dur){
  char.classList.remove(dir==="l"?"glance-r":"glance-l");
  pulse(char,dir==="l"?"glance-l":"glance-r",dur||950);
}

/* Kepribadian tiap karakter. Interval aksi sesuai spesifikasi;
   sesekali ikut melirik ke karakter sebelahnya. */
var ACT={
  word:{min:5000,max:8000,first:[4200,6200],run:function(c){
    pulse(c,"act-greet",950);pulse(c,"happy",950);
    if(Math.random()<.35)glance(c,"r",900);
  }},
  ppt:{min:7000,max:10000,first:[3600,6000],run:function(c){
    pulse(c,"act-jump",720);pulse(c,"happy",760);
    if(Math.random()<.35)glance(c,Math.random()<.5?"l":"r",850);
  }},
  pdf:{min:6000,max:9000,first:[5200,7400],run:function(c){
    pulse(c,"wink",950);pulse(c,"blush",1050);
    pulse(c,"happy",950);pulse(c,"act-wink",950);
    if(Math.random()<.3)glance(c,"r",900);
  }},
  gambar:{min:4000,max:7000,first:[2600,4600],run:function(c){
    /* Lebih sering melirik kiri, ke PDF di sebelahnya. */
    glance(c,Math.random()<.65?"l":"r",1050);
    if(Math.random()<.3)pulse(c,"happy",800);
  }}
};

var running=false,inView=true,tabVisible=!document.hidden;
var landingActive=screen.classList.contains("active");
function canRun(){
  return storyDone&&inView&&tabVisible&&landingActive&&!reduced.matches;
}

function scheduleBlink(char,first){
  char._t.blink=setTimeout(function(){
    if(!canRun())return;
    pulse(char,"blink",rand(120,180));
    scheduleBlink(char,false);
  },first?rand(1000,2800):rand(3000,8000));
}
function scheduleAct(char,first){
  var cfg=ACT[char.getAttribute("data-kind")];
  if(!cfg)return;
  char._t.act=setTimeout(function(){
    if(!canRun())return;
    cfg.run(char);
    scheduleAct(char,false);
  },first?rand(cfg.first[0],cfg.first[1]):rand(cfg.min,cfg.max));
}

var TRANSIENT=["blink","wink","blush","happy","react","glance-l","glance-r",
  "act-greet","act-jump","act-wink"];
function startIdle(){
  if(running||!canRun())return;
  running=true;
  chars.forEach(function(char){
    scheduleBlink(char,true);
    scheduleAct(char,true);
  });
}
function stopIdle(){
  if(!running)return;
  running=false;
  chars.forEach(function(char){
    Object.keys(char._t).forEach(function(k){clearTimeout(char._t[k]);});
    TRANSIENT.forEach(function(cls){char.classList.remove(cls);});
  });
  icons.classList.remove("look-down");
}
function syncIdle(){
  /* Reduced-motion dinyalakan di tengah cerita: akhiri langsung ke
     state Mungil tenang, jangan biarkan animasi menggantung. */
  if(reduced.matches&&!storyDone)finishStory();
  if(canRun())startIdle();else stopIdle();
}
chars.forEach(function(char){char._t={};});

/* Pause/resume: viewport, tab, dan layar aktif. */
var io=null;
if("IntersectionObserver" in window){
  io=new IntersectionObserver(function(entries){
    inView=entries[0].isIntersecting;
    syncIdle();
  },{threshold:.12,rootMargin:"60px 0px"});
  io.observe(zone);
}
function onVisibility(){
  tabVisible=!document.hidden;
  syncIdle();
}
document.addEventListener("visibilitychange",onVisibility);
var mo=new MutationObserver(function(){
  landingActive=screen.classList.contains("active");
  if(!landingActive)document.body.classList.add("entered");
  syncIdle();
});
mo.observe(screen,{attributes:true,attributeFilter:["class"]});
if(reduced.addEventListener)reduced.addEventListener("change",syncIdle);

/* Cerita pembuka 1x: pose siaga gembul-panik (.kf-armed) dipasang
   sekarang — di belakang splash bila splash tampil — lalu .kf-play
   dimulai tepat saat tirai splash selesai terangkat. Tirai CSS
   berjalan 0,92-1,28 detik, jadi cerita mulai 1,13 detik (~150ms
   sebelum tirai tuntas, karakter sudah terlihat). Refresh tanpa
   splash: mulai 0,45 detik, setelah card masuk. Setelah 3,0 detik
   kelas cerita dicabut; pose dasar .char persis frame akhir Mungil,
   lalu idle Fase 2 + sapaan Word/PDF menyusul tanpa lompatan. */
var enteredTimer=null;
function finishStory(){
  if(storyDone&&!icons.classList.contains("kf-armed"))return;
  clearTimeout(storyTimer);clearTimeout(settleTimer);
  icons.classList.remove("kf-armed","kf-play");
  icons.classList.add("kf-settled");
  document.body.classList.remove("kf-story-armed");
  var wasDone=storyDone;
  storyDone=true;
  syncIdle();
  if(!wasDone&&!reduced.matches&&landingActive){
    greetTimer=setTimeout(function(){
      if(!landingActive)return;
      chars.forEach(function(char){
        var kind=char.getAttribute("data-kind");
        if(kind==="word"){pulse(char,"act-greet",950);pulse(char,"happy",950);}
        if(kind==="pdf"){pulse(char,"wink",950);pulse(char,"blush",1050);pulse(char,"happy",950);}
      });
    },260);
  }
}
if(!reduced.matches){
  icons.classList.add("kf-armed");
  document.body.classList.add("kf-story-armed");
  storyTimer=setTimeout(function(){
    icons.classList.add("kf-play");
    settleTimer=setTimeout(finishStory,3050);
  },splash?1130:450);
}else{
  icons.classList.add("kf-settled");
}
/* Saat splash tampil, tandai selesai sebelum kelas kf-intro dicabut
   (1,3 detik) supaya entrance tidak tiba-tiba berputar setelahnya. */
enteredTimer=setTimeout(function(){
  document.body.classList.add("entered");
},splash?1200:1320);

/* Micro-interaction: karakter merespons sentuhan/hover dengan
   gerakan kecil dan ekspresi senang. Tidak menahan klik, jadi
   pemilih file tetap terbuka sinkron seperti sebelumnya. */
chars.forEach(function(char){
  char.addEventListener("pointerenter",function(ev){
    if(ev.pointerType&&ev.pointerType!=="mouse")return;
    if(reduced.matches||!storyDone)return;
    pulse(char,"react",560);pulse(char,"happy",620);
  });
  char.addEventListener("pointerdown",function(){
    if(reduced.matches||!storyDone)return;
    pulse(char,"react",560);pulse(char,"happy",620);
  });
});
/* Tombol Pilih File ditekan: semua karakter melirik ke bawah. */
var lookTimer=null;
function lookDown(){
  if(reduced.matches||!storyDone)return;
  icons.classList.add("look-down");
  clearTimeout(lookTimer);
  lookTimer=setTimeout(function(){icons.classList.remove("look-down");},780);
}
var pickBtn=document.getElementById("pickBtn");
if(pickBtn)pickBtn.addEventListener("pointerdown",lookDown);
zone.addEventListener("keydown",function(ev){
  if(ev.key==="Enter"||ev.key===" ")lookDown();
});

/* Teks berjalan: kontrol jeda/lanjut. */
var ticker=document.getElementById("ticker");
var tickerPause=document.getElementById("tickerPause");
function onTickerPause(){
  var paused=ticker.classList.toggle("paused");
  tickerPause.setAttribute("aria-pressed",paused?"true":"false");
  tickerPause.setAttribute("aria-label",paused?"Lanjutkan teks berjalan":"Jeda teks berjalan");
}
if(ticker&&tickerPause)tickerPause.addEventListener("click",onTickerPause);

/* Label hamburger mengikuti keadaan menu (ikonnya berubah jadi X). */
var burger=document.getElementById("burgerBtn");
var burgerMo=null;
if(burger){
  burgerMo=new MutationObserver(function(){
    burger.setAttribute("aria-label",
      burger.getAttribute("aria-expanded")==="true"?"Tutup menu":"Buka menu");
  });
  burgerMo.observe(burger,{attributes:true,attributeFilter:["aria-expanded"]});
}

/* Section berikutnya fade-up sekali saat masuk viewport.
   Yang sudah terlihat saat halaman dibuka langsung ditampilkan
   tanpa animasi supaya tidak berkedip. */
var revealIo=null;
var reveals=document.querySelectorAll(".reveal");
if(!reduced.matches&&"IntersectionObserver" in window&&reveals.length){
  document.documentElement.classList.add("motion-ok");
  revealIo=new IntersectionObserver(function(entries){
    entries.forEach(function(entry){
      if(entry.isIntersecting){
        entry.target.classList.add("in");
        revealIo.unobserve(entry.target);
      }
    });
  },{threshold:.08,rootMargin:"0px 0px -6% 0px"});
  reveals.forEach(function(el){
    if(el.getBoundingClientRect().top>window.innerHeight*.92){
      revealIo.observe(el);
    }else{
      el.classList.add("in");
    }
  });
}

/* Bersihkan timer, observer, dan listener saat halaman ditinggalkan. */
function cleanup(){
  stopIdle();
  clearTimeout(storyTimer);
  clearTimeout(settleTimer);
  clearTimeout(greetTimer);
  clearTimeout(enteredTimer);
  clearTimeout(lookTimer);
  if(io)io.disconnect();
  if(revealIo)revealIo.disconnect();
  mo.disconnect();
  if(burgerMo)burgerMo.disconnect();
  document.removeEventListener("visibilitychange",onVisibility);
  if(reduced.removeEventListener)reduced.removeEventListener("change",syncIdle);
  if(tickerPause)tickerPause.removeEventListener("click",onTickerPause);
}
window.addEventListener("pagehide",cleanup);

/* Keadaan gerak untuk pengujian manual di konsol. */
window.KecilkanFileMotion={
  state:function(){
    return {running:running,inView:inView,tabVisible:tabVisible,
      landingActive:landingActive,reducedMotion:reduced.matches,
      storyDone:storyDone,
      storyPhase:icons.classList.contains("kf-play")?"playing":
        icons.classList.contains("kf-armed")?"armed":"settled",
      characters:chars.length};
  }
};

syncIdle();
})();

/* ============================================================
   KecilkanFile — modul gerak maskot footer.
   Timeline ceritanya murni CSS keyframes (satu loop +-20 detik,
   semua layer berbagi durasi --fm-dur). Modul ini hanya mengatur
   kapan loop berjalan: mulai saat maskot pertama terlihat, pause
   di posisi terakhir saat keluar viewport / tab tidak aktif /
   pindah ke layar kompresi, lalu resume tanpa refresh. Tanpa
   timer berkala, jadi tidak ada timer ganda atau kebocoran.
   prefers-reduced-motion: loop tidak pernah dinyalakan, maskot
   diam pada pose dasar tersenyum.
   ============================================================ */
(function(){
"use strict";
var mascot=document.getElementById("footerMascot");
if(!mascot)return;
var reduced=window.matchMedia("(prefers-reduced-motion: reduce)");
var inView=false,tabVisible=!document.hidden,started=false;

function sync(){
  var live=inView&&tabVisible&&!reduced.matches;
  if(live)started=true;
  mascot.classList.toggle("fm-live",live);
}
/* Tanpa IntersectionObserver, nyalakan langsung supaya maskot
   tetap hidup di browser lama. */
var io=null;
if("IntersectionObserver" in window){
  io=new IntersectionObserver(function(entries){
    inView=entries[0].intersectionRatio>=0.15;
    sync();
  },{threshold:[0,0.15]});
  io.observe(mascot);
}else{
  inView=true;
  sync();
}
function onVisibility(){
  tabVisible=!document.hidden;
  sync();
}
document.addEventListener("visibilitychange",onVisibility);
if(reduced.addEventListener)reduced.addEventListener("change",sync);

/* Variasi kecil tiap loop: durasi digeser acak 19,3-20,7 detik di
   batas putaran, jadi jeda kedipan tidak persis sama setiap siklus.
   Pose awal dan akhir loop identik, jadi pergeseran tidak melompat. */
var actor=mascot.querySelector(".fm-actor");
var lastDurChange=0;
function onIteration(ev){
  /* Event iterasi layer anak ikut menggelembung ke sini; hanya
     putaran actor sendiri yang dihitung, sekali per siklus. */
  if(ev.target!==actor||ev.animationName!=="fmActor")return;
  var now=Date.now();
  if(now-lastDurChange<1000)return;
  lastDurChange=now;
  mascot.style.setProperty("--fm-dur",(19.3+Math.random()*1.4).toFixed(2)+"s");
}
if(actor)actor.addEventListener("animationiteration",onIteration);

function cleanup(){
  if(io)io.disconnect();
  document.removeEventListener("visibilitychange",onVisibility);
  if(reduced.removeEventListener)reduced.removeEventListener("change",sync);
  if(actor)actor.removeEventListener("animationiteration",onIteration);
}
window.addEventListener("pagehide",cleanup);

/* Keadaan gerak untuk pengujian manual di konsol. */
window.KecilkanFileMascot={
  state:function(){
    return {live:mascot.classList.contains("fm-live"),started:started,
      inView:inView,tabVisible:tabVisible,reducedMotion:reduced.matches,
      duration:mascot.style.getPropertyValue("--fm-dur")||"20s"};
  }
};
})();
