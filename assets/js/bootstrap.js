/* KecilkanFile — bootstrap: tema & splash diputuskan sebelum render
   supaya tidak ada flash warna salah. File kecil ini sengaja dimuat
   di <head>; logika aplikasi ada di assets/js/app.js. */
/* Tema & splash diputuskan sebelum render supaya tidak ada flash warna salah. */
(function(){
  try{
    var t=localStorage.getItem("kf_theme");
    if(t==="dark"||t==="light")document.documentElement.setAttribute("data-theme",t);
  }catch(e){}
  try{
    var seen=sessionStorage.getItem("kf_intro_seen")==="1";
    var reduced=window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if(!seen&&!reduced)document.documentElement.classList.add("kf-intro");
  }catch(e){}
})();
