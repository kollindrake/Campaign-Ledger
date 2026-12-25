# Public site

The address of an installation, `/`, opens a page visitors can browse without an account. **Log in** is in the top navigation, for everyone with an account.

Until something is published, visitors see only the campaign's name and artwork. While no Master User exists and setup is enabled, the page also links to setup.

## Publishing an entry

Open an entry and choose **Publish to public site**. **Take off the public site** removes it again. This needs the permission **Publish to Public Site** in the entry's directory (see [accounts-and-roles.md](accounts-and-roles.md)).

Publishing is separate from **Shared with players** and from `@everyone`, which both mean signed-in members. An entry that is GM-only, or in an archived or GM-only place, can't be seen by visitors even if it is marked as published. Deleting an entry unpublishes it.

## Settings

**Campaign Settings → General → Public Site** (needs Manage Campaign):

- turn the public site off: visitors then see only the campaign's name, artwork and **Log in**, and published entries can't be opened (they stay marked);
- show the campaign's tagline and introduction;
- use the [homepage](homepage.md) as the front page. Each row of the homepage has its own **Show on the public site too**, off to begin with.

The page also lists what is published.

## Addresses

| Address | Shows |
| --- | --- |
| `/` | The front page |
| `/k/<kind>` | Published entries of one kind |
| `/e/<identifier>` | A published entry |
| `/search` | Search in published entries |
| `/media/<file>` | An image used by a page a visitor can see |

A private entry, an unknown address and a private image all answer the same "Not found".

## What a visitor never gets

Pages are built on the server for a visitor with no permissions, so private text isn't sent and then hidden. Left out: GM notes and secrets, the names of private entries (a link to one reads "Unknown", without its title or address), relations, page history, editors' and players' names, reminders, directories, and fields that point at private entries. Images are served only when a public page uses them.

After signing in from a public entry you land on the same entry in the campaign. From any other link, you go to the page you were trying to open if you may open it, else to the campaign's front page.
