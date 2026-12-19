if (window.isSecureContext && "serviceWorker" in navigator && window.top === window) {
  navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" })
    .catch(error => console.warn("ECS Service Worker 注册失败", error));
}
