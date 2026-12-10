# MPL visual system

## Direction

Midnight Navy, Copper and Jade: a restrained spatial interface for the existing MPL site. Keep the current routes, page structure, copy, data and interactions. Use depth to clarify hierarchy, with fine borders, quiet inset highlights and low-contrast shadows. Avoid decorative gradients, glow, glass panels and unnecessary motion.

## Color tokens

| Role | Token | Value |
| --- | --- | --- |
| Page background | `--background-primary` | `#0B1522` |
| Surface | `--surface-primary` | `#142335` |
| Raised surface | `--surface-elevated` | `#1D3044` |
| Primary text | `--text-primary` | `#ECEAE3` |
| Muted text | `--text-secondary` | `#AAB5C1` |
| Borders | `--border-primary` | `#334558` |
| Copper accent | `--accent-copper` | `#C47F58` |
| Jade accent | `--accent-jade` | `#5C9788` |

Legacy token names remain as aliases for the existing component styles. Copper is the primary action and emphasis color; jade is used for positive status and secondary emphasis.

## Interaction and accessibility

- Preserve the existing typefaces, page layouts, content and responsive breakpoints.
- Keep visible keyboard focus using a jade outline with spacing from the focused control.
- Keep form fields legible on raised dark surfaces and retain native dark control rendering.
- Respect `prefers-reduced-motion` and maintain readable contrast for muted copy and data tables.
- Reuse the existing jersey destination and viewer; do not add a second jersey experience.
