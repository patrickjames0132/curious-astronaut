# Authorship — what to do if someone passes Curious Astronaut off as their own

A runbook for the day it happens, so the response isn't worked out under
stress. Written 2026-12-26, from the *Authorship & credit* theme in
[OnePager.md](../OnePager.md). Why the project is MIT, and why that stays
settled, is in [licensing.md](licensing.md).

> **Not legal advice.** This is the engineering reasoning and the mechanics.
> If money is at stake (someone selling a copy, a dispute over who wrote it),
> a short consult with an IP attorney is worth more than this page.

## First, work out which kind of problem it is

Most "they stole it" cases are one of four things, and only two of them are
something you can act on.

| What they did | Is it allowed? | What to do |
| --- | --- | --- |
| Forked or copied the code, **kept `LICENSE` and the file headers**, renamed it, maybe sells it | **Yes.** That is exactly what MIT permits | Nothing legal. Make sure the original is the easier one to find (below) |
| Copied the code and **stripped the copyright notice** (removed `LICENSE`, scrubbed the headers, claims sole authorship) | **No.** MIT's one real condition is broken, so the copy infringes | Ask first, then a DMCA notice |
| Uses the **name** "Curious Astronaut" (or a confusable one) for their own product | **No.** MIT grants no rights to the name; see the README's "Name" section | Ask them to rename. A trademark matter, **not** a DMCA one |
| **Reimplemented the ideas** in their own code | **Yes.** No license or copyright covers ideas | Nothing legal. The DOI, dated releases and a preprint are what establish you came first |

**What MIT requires, exactly:** that "the above copyright notice and this
permission notice shall be included in all copies or substantial portions of
the Software." That's all. It does **not** require credit in a fork's UI,
README, website or marketing. A fork that keeps `LICENSE` in the repo but
never mentions you anywhere else is within its rights, however much it stings.

**A caution about the copyright claim itself.** Much of this code was written
with Claude (the `Co-Authored-By` trailers say so), and US copyright covers
only human authorship. You can still claim the design, the selection and
arrangement, and your own edits, but a DMCA notice is a statement made in good
faith, under penalty of perjury. Describe the work as what it is ("the
Curious Astronaut software, which I designed and authored with AI
assistance") and keep the claim accurate. The **notice-stripping** itself
stays a clean breach of the license either way.

## Gather the evidence before contacting anyone

Do this first: once contacted, they can change or delete things.

1. **Their copy, frozen.** Save each infringing page at the Wayback Machine
   (web.archive.org → "Save Page Now") and keep the archived URLs. Screenshot
   the parts that claim authorship.
2. **The match.** Find files that are identical or nearly so: `diff` their
   copy against ours at a nearby tag. Distinctive strings make this quick
   (see "The watch" below). Note which files had our header removed.
3. **Our dates.** All public and independently timestamped:
   - the first commit, `2505b5c5` on 2026-06-27 (`git log --reverse | head`),
     and the tags (`git tag --sort=creatordate`);
   - PyPI upload times on each release's page (first release: 8.3.0,
     2026-09-27);
   - the Zenodo records under concept DOI
     [10.5281/zenodo.25640055](https://doi.org/10.5281/zenodo.25640055);
   - the Software Heritage archive of
     `https://github.com/patrickjames0132/curious-astronaut`, first archived
     2026-12-26 as snapshot `swh:1:snp:7b980daf6080fd9dd9ae55736bd53a393483ebca`
     and re-crawled by them afterwards (look it up at
     archive.softwareheritage.org).
4. **Which of their releases, and when.** If they publish packages, note the
   names and dates.

## Ask first

Most of these cases are carelessness, not theft, and a polite request fixes
them faster than a takedown. Open an issue on their repo, or email them:

> Hi, `<project>` appears to be based on Curious Astronaut
> (https://github.com/patrickjames0132/curious-astronaut), which is
> MIT-licensed. You're welcome to use it, but the MIT License requires the
> copyright notice to stay with the code, and it has been removed from
> `<files>`. Could you restore `LICENSE` and the file headers? An
> acknowledgement in your README would be appreciated too. Thanks!

For the **name**, the same tone: say "Curious Astronaut" is this project's
name, and ask them to pick their own so users don't confuse the two.

Give it a week or two before escalating.

## Escalate: a DMCA takedown notice

For copied code with the notice stripped, when asking didn't work.

- **GitHub**: the DMCA form at github.com/contact/dmca, with GitHub's
  guide to writing the notice linked from it. It needs: the original work (our
  repo URL), the infringing URLs, your contact details, a statement of
  good-faith belief that the use is unauthorized, a statement that the notice
  is accurate under penalty of perjury, and your signature (typed name).
  Know before sending: **GitHub publishes the notice** in its public
  `github/dmca` repository (personal contact details redacted), and the other
  side can file a counter-notice, after which GitHub may restore the content
  unless you go to court.
- **PyPI, npm and other hosts**: each has its own process for copyright
  complaints. Look up the current one when it's needed rather than trusting a
  note written in advance.
- **A website or hosted service**: send the notice to the hosting provider's
  abuse or DMCA contact (`whois` or the site's footer finds it).

US copyright **registration** isn't needed to send a DMCA notice. It is
needed to sue, and statutory damages depend on when it was filed (see the
registration ticket in the OnePager).

## The name

Until "Curious Astronaut" is a registered trademark, the rights come from use
and are enforceable mainly by asking, and, if it ever matters, through an
attorney. Registering it (the USPTO ticket in the OnePager) is what makes a
rename request firm. Use ™, not ®, until registration is granted.

## The watch

A light check, folded into the competitive sweeps the OnePager already
records under "Why it exists", rather than a new routine:

- **Google Alert** on `"Curious Astronaut"` (set once, then it emails).
- **GitHub's fork network**:
  `https://github.com/patrickjames0132/curious-astronaut/network/members`.
- **GitHub code search** for strings that are ours and survive a rename of the
  package: `"Frontend not built yet"` (the hint `app.py` serves) and
  `useFeatureReady` (the frontend's feature gate). A copy that scrubbed the
  headers usually keeps these.
- **PyPI search** for look-alike package names.

## Keep the original the one people find

The protection that never fails: a copy freezes at the version it took, while
this project keeps shipping. Keep the README, the DOI badge and the PyPI page
current, cite the DOI wherever the project is mentioned, and the original stays
the obvious one.
