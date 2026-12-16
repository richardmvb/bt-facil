export default {
  extends: ['@commitlint/config-conventional'],
  plugins: [
    {
      rules: {
        'no-co-author': ({ body, footer, header }) => [
          !/^\s*co-authored-by\s*:/im.test(`${header ?? ''}\n${body ?? ''}\n${footer ?? ''}`),
          'Commit messages must not include Co-authored-by trailers',
        ],
      },
    },
  ],
  rules: {
    'no-co-author': [2, 'always'],
  },
};
