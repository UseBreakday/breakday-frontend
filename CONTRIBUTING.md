# Contributing

1. Pick an open issue, or open one to agree on the idea first.
2. Fork the repo and make a branch.
3. Add or change a test that shows your change works.
4. Run the same checks as CI:

   ```bash
   npm run typecheck && npm test && npm run build && npm run test:e2e
   ```

5. Open a pull request. Add a picture if something looks different.

## Please keep to these

- Write for someone who has never used crypto. Short words, one idea at a time.
- Anything a person or the network typed goes through `esc()` before it joins the page.
- Use `bigint` for money. Floating point numbers are for drawing only.
- Check it with a keyboard, on a phone-sized screen, in light and dark mode, and with reduced motion on.
- Ask before adding a package. Every one is code people have to trust with their savings.
- Never commit a secret key, a seed phrase or a `.env` file.
