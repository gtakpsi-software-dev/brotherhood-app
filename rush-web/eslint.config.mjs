import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __dirname = dirname(fileURLToPath(import.meta.url));

const compat = new FlatCompat({ baseDirectory: __dirname });

const eslintConfig = [
  ...compat.extends("next/core-web-vitals"),
  {
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "^\\.\\./|(^|/)(backend|rush-public)(/|$)",
              message: "rush-web stands alone: use @/ imports and never reach into the brother app or APIs.",
            },
          ],
        },
      ],
    },
  },
];

export default eslintConfig;
