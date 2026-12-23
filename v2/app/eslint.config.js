const expo = require("eslint-config-expo/flat");
module.exports = [...expo, { ignores: ["dist/*", ".expo/*", "scripts/*", "e2e/*.mjs"] }, { files: ["e2e/*.ts"], rules: { "react-hooks/rules-of-hooks": "off" } }, {
  files: ["src/**/*.tsx"],
  rules: { "no-restricted-syntax": ["error", {
    selector: "JSXElement[openingElement.name.name='Link'] > JSXElement > JSXOpeningElement[name.name=/^(View|Text|Txt)$/]",
    message: "Android ignores taps on this. Use Pressable inside <Link asChild>.",
  }] },
}];
