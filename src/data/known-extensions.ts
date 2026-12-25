/**
 * Popular extensions worth impersonating, with every ID their makers publish.
 *
 * A wrong ID here accuses the genuine extension, so only add IDs stated by the
 * maker (own repository or site), and include beta and Edge builds.
 */
export interface KnownExtension {
  name: string;
  ids: string[];
  // The name means nothing else, so its mere presence in a title is telling.
  distinctive?: boolean;
}

export const KNOWN_EXTENSIONS: KnownExtension[] = [
  {
    // github.com/MetaMask/providers: external-extension-config.json
    name: "MetaMask",
    distinctive: true,
    ids: [
      "nkbihfbeogaeaoehlefnkodbefgpgknn",
      "pbbkamfgmaedccnfkmjcofcecjhfgldn",
      "ljfoeinjpaedjfecbmggjgodbgkmjkjk",
      "ejbalbakoplchlghecdalmeeeajnimhm",
    ],
  },
  {
    // github.com/bitwarden/clients: apps/desktop native-messaging allowlist
    name: "Bitwarden",
    distinctive: true,
    ids: [
      "nngceckbapebfimnlniiiahkandclblb",
      "hccnnhgbibccigepcmlgppchkpfdophk",
      "jbkfoedolllekgbhcbcoahefnbanhhlh",
      "ccnckbpmaceehanjmeomladnmlffdjgn",
    ],
  },
  {
    // github.com/keepassxreboot/keepassxc: NativeMessageInstaller.cpp
    name: "KeePassXC-Browser",
    ids: [
      "oboonakemofpalcgghocfoadofidjkkk",
      "pdffhmdngciaglkoonimfcmckehcpafo",
    ],
  },
  {
    // github.com/uBlockOrigin/uBOL-home: README.md
    name: "uBlock Origin Lite",
    ids: [
      "ddkjiahejlhfcafbddmgiahcphecmpfh",
      "cimighlppcgcoapaliogpjjdehbnofhn",
    ],
  },
  {
    // github.com/darkreader/darkreader: README.md
    name: "Dark Reader",
    ids: [
      "eimadpbcbfnmbkopoojfekhnkhdbieeh",
      "ifoakfbpdcdoeenechcleahebpibofpc",
    ],
  },
  {
    // github.com/Tampermonkey/tampermonkey: README.md (stable, beta)
    name: "Tampermonkey",
    ids: [
      "dhdgffkkebhmkfjojejmpbldmpobfkfo",
      "gcalenpjmijncebpfijmoaglllgpjagf",
    ],
  },
  {
    // github.com/ajayyy/SponsorBlock: README.md
    name: "SponsorBlock",
    ids: ["mnjggcdmjocbbbhaepdhchncahnbgone"],
  },
  {
    // github.com/facebook/react: packages/react-devtools-extensions/README.md
    name: "React Developer Tools",
    ids: [
      "fmkadmapgofadopljbjfkapdkoienihi",
      "gpphkfbcpidddadnkolkpfckpihlkkil",
    ],
  },
];
