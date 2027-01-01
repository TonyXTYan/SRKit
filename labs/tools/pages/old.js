// Right after the line that says a lab did not come, in the words of any browser since 2010: an older one that cannot read the scripts of a lab would say nothing at all.
// What it asks for is what the labs are written with. The newest of it are toSorted() and :has().
(function () {
  var has = function (it) { try { return window.CSS.supports(it); } catch (e) { return false; } };
  if ("noModule" in document.createElement("script") && [].toSorted && window.WebAssembly && has("selector(:has(a))") && has("(height: 1svh)")) return;
  var all = document.querySelectorAll(".failed"), it = all[all.length - 1];
  it.textContent = "This browser is older than the labs are made for, so this one may not work. They need Chrome or Edge 110, Firefox 121, Safari 16, or later.";
  it.hidden = false;
  it.removeAttribute("hidden");
}());
