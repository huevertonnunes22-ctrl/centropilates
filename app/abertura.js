// Abertura Mola: aparece uma vez por aba; clique pula. Sai abrindo o anel. Sem animação para quem pede menos movimento.
(function () {
  var visto = false;
  try { visto = sessionStorage.getItem("mola-abertura") === "1"; } catch (e) {}
  var reduz = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (visto || reduz) { document.documentElement.classList.add("sem-abertura"); return; }
  try { sessionStorage.setItem("mola-abertura", "1"); } catch (e) {}
  document.addEventListener("DOMContentLoaded", function () {
    var el = document.getElementById("abertura");
    if (!el) return;
    var fim = function () {
      if (!el.parentNode || el.classList.contains("sai")) return;
      var anel = el.querySelector(".ab-anel");
      if (anel) {
        var r = anel.getBoundingClientRect();
        el.style.setProperty("--cx", (r.left + r.width / 2) + "px");
        el.style.setProperty("--cy", (r.top + r.height / 2) + "px");
      }
      el.classList.add("sai");
      var b = document.createElement("div");
      b.className = "ab-borda";
      b.style.left = el.style.getPropertyValue("--cx") || "50%";
      b.style.top = el.style.getPropertyValue("--cy") || "50%";
      document.body.appendChild(b);
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); if (b.parentNode) b.parentNode.removeChild(b); }, 1050);
    };
    var t = setTimeout(fim, 2950);
    el.addEventListener("click", function () { clearTimeout(t); fim(); });
  });
})();
