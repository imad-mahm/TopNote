# Security policy

## Reporting a problem

**Please don't open a public issue.** Report it privately instead: [**Report a vulnerability**](https://github.com/imad-mahm/TopNote/security/advisories/new) (you need a GitHub account). Only you and the maintainer can see the report.

Please include:

- the TopNote version, and your Windows or Linux version
- the steps to reproduce it
- what someone could do with it

Never include your Spotify login, or the `secrets.json` file some Linux systems have in the config folder.

TopNote is a hobby project, so there's no guaranteed response time and no bug bounty. Please keep the details private until a fixed version is out. You'll be credited in the release notes if you'd like.

## Supported versions

Only the [latest release](https://github.com/imad-mahm/TopNote/releases/latest) gets security fixes.

## What matters most

- **The Spotify login:** a way to read the saved login, or to make it end up in the logs, `settings.json` or the interface.
- **Updates:** a way to make TopNote install something that isn't an official release.
- **Text from outside:** song titles, lyrics or translations that manage to run code.

Problems in Spotify, LRCLIB or WebView2 themselves should go to whoever makes them. Windows warning about the installer is expected, because it isn't code-signed.
