const expo = require("eslint-config-expo/flat");
module.exports = [...expo, { ignores: ["dist/*", ".expo/*", "scripts/*", "e2e/*.mjs"] }, { files: ["e2e/*.ts"], rules: { "react-hooks/rules-of-hooks": "off" } }];
