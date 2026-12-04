import { defineConfig, globalIgnores } from "eslint/config";
import next from "eslint-config-next";

export default defineConfig([
  globalIgnores([".next/**", ".next-cf/**", "out/**", "cloudflare/public/**"]),
  {
    extends: [...next],
  },
]);
