export function adminHeaders() {
  let key = sessionStorage.getItem("adminKey");
  if (key === null) {
    key = prompt("Masukkan kunci admin:") || "";
    sessionStorage.setItem("adminKey", key);
  }
  return { "X-Admin-Key": key };
}

export function resetKey() {
  sessionStorage.removeItem("adminKey");
}