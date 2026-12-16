# shadcn components use the UI SDK base (beta) with a custom style

`packages/ui` was created with `shadcn init --base ui-sdk`, using `@ui-sdk/core` from Vercel Labs (still in beta when this ADR was written), rather than the default Base UI or Radix bases. This choice follows the project owner's preference. Only the reusable component structure is taken from shadcn. shadcn's default look is thrown away and replaced with our own visual tokens (Hijau Daun leaf green, cream background, large rounded corners), because its default style was judged too stiff and "techy" for the target users.

## Consequences

Bugs or API changes typical of a beta version are likely. If UI SDK has serious problems, the migration option is the Base UI base, because the UI SDK rules in the shadcn skill follow the Base UI rules.
