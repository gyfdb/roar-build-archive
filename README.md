# roar-build-archive

Every Roblox Studio API dump since 2011, for [rapi.barkafterbark.com](https://rapi.barkafterbark.com).

It started as a copy of [setup-rbxcdn's archive](https://github.com/setup-rbxcdn/build-archive), which is a fork of [Anaminus' original](https://github.com/RobloxAPI/build-archive). They did the hard part. I made my own since the original says it'll stop updating at some point, and so new builds show up sooner.

## How it updates

Every hour, `update.ts` does two things:

- Asks Roblox which Studio build is out, and adds its dumps if it's new. Roblox hides the ids of older builds now, so the current one is all you can ask for.
- Gets anything setup-rbxcdn has that's missing here. They also repair dumps that Roblox broke, so their files win over the ones here. Nothing gets removed.

If a build's full dump is only a copy of the normal one, it's left out until setup-rbxcdn has a proper one.

## Using it

The format is the same as the original, [their README](https://github.com/RobloxAPI/build-archive#structure) explains it. Everything's at:

```
https://raw.githubusercontent.com/gyfdb/roar-build-archive/main/data/
```

`data/upstream.txt` is the last commit that got synced.

Don't clone this the normal way, it's about 40 MB to download but over 8 GB once it's checked out. This skips the builds:

```powershell
git clone --sparse https://github.com/gyfdb/roar-build-archive
```

## License

MIT, same as the original.
