document.getElementById('dismiss').addEventListener('click', () => {
  void window.__TAURI__.window.getCurrentWindow().close();
});
