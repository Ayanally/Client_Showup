import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const useGhSubpath =
    process.env.GITHUB_PAGES === "true" || mode === "gh-pages";

  return {
    base: useGhSubpath ? "/Client_Showup/" : "/",
    plugins: [react()],
    server: {
      proxy: {
        "/api": {
          target: "http://127.0.0.1:8788",
          changeOrigin: true,
        },
      },
    },
  };
});
