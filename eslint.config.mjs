import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'frontend/**/*', 'shared/**/*', 'backend/functions/**/*'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
