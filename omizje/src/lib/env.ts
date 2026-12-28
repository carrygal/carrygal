import "server-only";

export function appUrl() {
  return (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");
}

export function isSecureDeployment() {
  return appUrl().startsWith("https://");
}

export function registrationAllowed() {
  return (process.env.ALLOW_REGISTRATION ?? "true").toLowerCase() !== "false";
}

export function uploadDir() {
  return process.env.UPLOAD_DIR ?? "./uploads";
}
