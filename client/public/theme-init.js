// Apply the chosen look before anything is drawn (see src/common/utils/theme.js)
try {
  var t = localStorage.getItem("theme");
  if (t === "classic" || t === "dark") {
    document.documentElement.setAttribute("data-theme", t);
    document.querySelector('meta[name="theme-color"]').setAttribute("content", t === "dark" ? "#1f1d1b" : "#fff7ed");
  }
} catch (e) {}
