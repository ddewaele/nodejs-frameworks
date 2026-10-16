import nx from '@nx/eslint-plugin';

export default [
  ...nx.configs['flat/base'],
  ...nx.configs['flat/typescript'],
  ...nx.configs['flat/javascript'],
  {
    ignores: [
      '**/dist',
      '**/out-tsc',
      '**/vite.config.*.timestamp*',
      '**/vitest.config.*.timestamp*',
    ],
  },
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx'],
    rules: {
      '@nx/enforce-module-boundaries': [
        'error',
        {
          enforceBuildableLibDependency: true,
          allow: ['^.*/eslint(\\.base)?\\.config\\.[cm]?[jt]s$'],
          // Dependency direction (spec 01 §4). A project must satisfy every constraint
          // whose sourceTag it carries: the scope rule AND its context rule.
          depConstraints: [
            { sourceTag: 'scope:app', onlyDependOnLibsWithTags: ['*'] },
            {
              sourceTag: 'scope:domain',
              onlyDependOnLibsWithTags: ['scope:domain', 'scope:shared'],
            },
            {
              sourceTag: 'scope:infra',
              onlyDependOnLibsWithTags: ['scope:shared'],
            },
            {
              sourceTag: 'scope:shared',
              onlyDependOnLibsWithTags: ['scope:shared'],
            },
            {
              sourceTag: 'context:identity',
              onlyDependOnLibsWithTags: [
                'context:identity',
                'context:audit',
                'scope:shared',
              ],
            },
            {
              sourceTag: 'context:organisations',
              onlyDependOnLibsWithTags: [
                'context:organisations',
                'context:identity',
                'context:audit',
                'scope:shared',
              ],
            },
            {
              sourceTag: 'context:expenses',
              onlyDependOnLibsWithTags: [
                'context:expenses',
                'context:organisations',
                'context:identity',
                'context:audit',
                'scope:shared',
              ],
            },
            {
              sourceTag: 'context:approvals',
              onlyDependOnLibsWithTags: [
                'context:approvals',
                'context:expenses',
                'context:organisations',
                'context:identity',
                'context:audit',
                'scope:shared',
              ],
            },
            {
              sourceTag: 'context:audit',
              onlyDependOnLibsWithTags: ['context:audit', 'scope:shared'],
            },
          ],
        },
      ],
    },
  },
  {
    files: [
      '**/*.ts',
      '**/*.tsx',
      '**/*.cts',
      '**/*.mts',
      '**/*.js',
      '**/*.jsx',
      '**/*.cjs',
      '**/*.mjs',
    ],
    // Override or add rules here
    rules: {},
  },
];
