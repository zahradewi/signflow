export const API =
  location.hostname === "127.0.0.1" || location.hostname === "localhost"
    ? "http://127.0.0.1:8000/api/v1"
    : "https://signflow-5azx.vercel.app/api/v1";