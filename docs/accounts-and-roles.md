# Accounts and roles

Who a person is (the **account type**) and what they may do (their **roles**) are separate. A Campaign Ledger installation works like a Discord server: everyone who signs in is a member, members hold roles, and directories can override what a role may do inside them.

Sign-in, invitations, passwords and two-factor are in [authentication.md](authentication.md). What visitors without an account see is in [public-site.md](public-site.md).

Code: `src/lib/permissions.ts` (the permission list), `src/lib/server/auth/roles.ts` (the rules), `src/lib/server/access.ts` (the checks per directory and entry), `src/lib/server/auth/member-access.ts` (what staff are shown about one member or role), `src/lib/server/auth/roles-upgrade.ts` (the upgrade).

## Account types

| Type | Who | What it means |
| --- | --- | --- |
| **Master User** | Exactly one, made at setup | Every permission, and no hierarchy. Always uses two-factor. Nobody can change, suspend, demote or delete it. Only this account opens the Security settings. |
| **Operator User** | Members with `Administrator` | Every permission, whatever a directory denies, but still ranked: can only manage members and roles below their own highest role. |
| **Standard User** | Everyone else | What `@everyone` and their roles grant. |

A member becomes an Operator User in two ways: the Master User or an Operator User picks the type for an account ranked below them, or the member holds a role that grants `Administrator`. Turning `Administrator` on for a role asks you to confirm and says who becomes an Operator User. They go back to Standard User as soon as the last such role is gone.

An Operator User without any role has rank 0, the same as every member without a role, so they can't manage those members. Give Operators a role near the top of the list.

## Roles

**Campaign Settings → Accounts & Roles** has the pages **Members**, **Roles**, **Security** and **Audit Log**. Each one shows only to members with the matching permission.

- Every member has `@everyone` (position 0) and any number of other roles.
- A role has a name, permissions, a unique position, and optionally a colour and **List its members separately** (they get their own group in the member list). Colour and group each come from the member's highest role that has that setting.
- Permissions add up. A permission left off in one role never takes away what another role grants.
- **Rank** is the position of a member's highest role. Managing an account, or giving and taking roles, needs the permission and a higher rank than the other member. Equal rank is refused.
- With `Manage Roles` you can create, edit, delete, move and assign roles below your own highest role. Both the old and the new position are checked when you move one. You can't change your own roles, and you can't grant a permission you don't have.

A new installation starts with `@everyone`, **Assistant Game Master** and **Game Master**. All of it can be changed, and the last two can be deleted.

## Permissions for one member

**Accounts & Roles → Members → Manage → View and edit permissions** makes an exception for one person without touching their roles or anyone else who has them. It needs `Manage Roles`.

- **Campaign-wide**: every permission except `Administrator` is **Inherit** (follow the roles), **Allow** or **Deny**. It applies in every directory that has no setting of its own for that member.
- **By directory**: each directory with whether the member can view it. **Set here** opens Directory Manager with that member picked; **Clear** sets the directory back to Inherit.
- Each line says the result and the rule that settled it, for example "Can view — granted by General" or "Cannot view — denied by member override in Settlements".

You can't change your own permissions, those of the Master User, or those of a member who isn't ranked below you, and you can only change a permission you hold. A campaign-wide setting is also refused when it would change something in a directory where you don't hold that permission: set it on single directories instead. `Administrator` can't be set for one member; it comes from the account type or a role. Directories you can't open are never named.

Changes are in the audit log as "Member permissions changed" and "Directory permissions changed".

## Directory permissions

**Campaign Settings → Structure → Directory Manager**, then **Permissions** on a directory. A top-level directory works as a category and a directory inside it as a channel. An entry follows the directory it is filed in.

Each permission is **Allow**, **Inherit** or **Deny**, for `@everyone`, a role or one member. They apply in this order, and later steps win:

1. what the member's roles grant everywhere;
2. the directory's `@everyone` denies, then its allows;
3. the denies of all the member's roles together, then the allows of all of them. An allow from any role wins, whatever its position;
4. the member's campaign-wide denies, then allows;
5. the member's denies in this directory, then allows. This is the most specific setting, so it wins;
6. without `View Directory`, nothing else in the directory is available.

A directory inside another starts as **Synced with parent**: it uses the parent's overrides and follows every change to them. **Customize** gives it a copy of its own, which no longer follows the parent. **Sync with parent** drops that copy again. A directory lists the ones synced with it, since a change there changes them too.

A member who can open a directory but not the one above it finds it one level up in the menu, and paths leave the closed one out, so its name isn't given away.

The Master User and Operator Users skip all of this.

Some actions need more than one permission:

| Action | Needs |
| --- | --- |
| Read GM-only entries, GM notes and secrets | View GM-only Content |
| Move an entry | Edit Entries where it is, Create Entries where it goes |
| Relate two entries | Edit Entries for both |
| Page history | Edit Entries and View GM-only Content |
| Import data | Import Data, and Create Entries, Edit Entries and View GM-only Content in each directory the file touches |
| Give roles while creating an account | Manage Accounts and Manage Roles |

Everything is checked on the server for pages, data requests and changes. The interface hides what you can't use, but that is only a convenience.

**Preview as player** shows the campaign as a member without any role sees it.

## Upgrading to data version 22

Adds the campaign-wide permissions of a member (`permissionOverrides` on the account). Nobody has any after the upgrade, so everyone keeps the access they had. There is no PostgreSQL schema change. Older versions refuse the upgraded data, because they would ignore a Deny.

## Upgrading from Campaign Owner, Game Master, Assistant Game Master and Player

Data version 19 and PostgreSQL schema `0010_accounts_and_roles`. The upgrade runs by itself at the first start and gives each account what it could already do:

| Before | Account type | Role |
| --- | --- | --- |
| Campaign Owner | Master User | none needed |
| Game Master | Standard User | Game Master |
| Assistant Game Master | Standard User | Assistant Game Master |
| Player | Standard User | none (`@everyone`) |
| Player who was a GM in the campaign (old data) | Standard User | Assistant Game Master |
| Game Master who was not a GM in the campaign (old data) | Standard User | none |

- **Nobody becomes an Operator User.** The Game Master role gets the separate permissions a Game Master had, without `Administrator`.
- The Game Master role also gets `Publish to Public Site`, which is new. The Assistant role does not.
- The Assistant role gets `Manage Maps` and `Import Data` only if those were switched on for assistants before.
- Two-factor that was required for a role stays required for the same people.
- GM-only directories get their own overrides: `@everyone` can't view them, the Game Master and Assistant roles can. Other directories inside a parent are synced.
- Account ids, usernames, emails, passwords, two-factor, recovery codes, sessions, invitations and the audit log are not changed. Old audit events keep the names of that time ("Game Master"). Each account gets one new event, "Account carried over to the new account types".
- Nothing is published to the public site.

Older versions refuse to open the upgraded database, so make a backup first.
