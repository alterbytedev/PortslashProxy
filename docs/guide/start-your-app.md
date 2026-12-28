# Start your app

From this template to your own app. Do it once, in this order.

## 1. Your own repository

Make it **private** unless everyone may read your code, and keep a line to the template for its updates:

```bash
git clone https://github.com/alterbytedev/alterbyte-saas-kit my-app && cd my-app
git remote rename origin template
git remote add origin git@github.com:you/my-app.git
git push -u origin main
```

## 2. Make it yours

| What | Where |
| --- | --- |
| Name and description | `src/config/site.ts`, `name` in `package.json` |
| Text of the homepage | `src/config/home.ts`, `src/config/home-features.ts` |
| Colours and logo | [The design system](../ai/design-system.md) |
| Menu and permissions | `src/config/nav.ts` |
| The samples | `npm run samples:remove`, see [Samples](./samples.md). Do it early: less to read and to test | <!-- samples:start, samples:end -->

Then `npm run check`, and commit.

## 3. Put it online

Follow [Deployment](./deployment.md), with secrets of your own: never those of `env.development`. Before the
first real user:

- Preview and production each have their own database.
- Email works, so people can verify their address and reset a password.
- The super admin has two-factor sign-in on, see [Second step](./sign-in-security.md#super-admins-need-two-factor).
- On GitHub, protect `main`: only pull requests, with the checks green.
- `npm run smoke https://your-site` passes, and you restored a backup once.

## 4. Get updates of the template

```bash
git fetch template
git switch -c update-template
git merge template/main
npm install && npm run check
```

Then open a pull request. Fewer conflicts when you add your own files and change few of those of the template.
When both changed a migration folder, keep both folders.

Ask for one in a while: "run a security audit". An AI agent then follows the skill `security-audit`.
