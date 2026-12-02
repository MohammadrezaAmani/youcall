// Classic script: surface startup errors even if an ES module cannot load.
(function () {
  var ready = false;
  function error(message) {
    if (ready) return;
    document.getElementById('status').textContent = 'خطا در بارگذاری';
    document.getElementById('error').textContent = message;
  }
  window.addEventListener('chat-client-ready', function () {
    ready = true;
    document.getElementById('create').disabled = false;
    if (document.getElementById('error').textContent === 'در حال بارگذاری برنامه…') {
      document.getElementById('error').textContent = '';
      if (document.getElementById('status').textContent === 'در حال بارگذاری…') document.getElementById('status').textContent = 'آماده اتصال';
    }
  });
  window.addEventListener('error', function (e) {
    if (!ready) error('بارگذاری برنامه ناموفق بود. صفحه را در Safari و با HTTPS باز کنید و دوباره بارگذاری کنید.');
  }, true);
  window.addEventListener('unhandledrejection', function () { error('آماده‌سازی برنامه ناموفق بود؛ صفحه را دوباره بارگذاری کنید.'); });
  setTimeout(function () { error('برنامه بارگذاری نشد؛ اتصال اینترنت یا نسخه مرورگر را بررسی کنید.'); }, 10000);
})();
