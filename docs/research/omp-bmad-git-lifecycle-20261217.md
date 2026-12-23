# Onderzoek: Git- en GitHub-lifecycle voor het OMP BMAD-profile

> Datum: 2026-12-17  
> Status: historisch, read-only onderzoek en advies; geen profielregels gewijzigd.
>
> **Vervangen (2026-12-23):** de branch-/worktree-aanbevelingen in dit rapport zijn
> niet het huidige beleid. Volg `agent/RULES.md`: één dedicated featurebranch per
> taak, taakgerelateerde extensie-output hoort in selectieve lokale commits, en
> het profiel heeft geen GitHub-PR-runtimeguard. Dit rapport is alleen gedateerde
> achtergrond en bewijs; gebruik de voorgestelde richtlijn niet boven de huidige
> profielregels.

## Vraag en scope

Hoe kan dit OMP-profile een duidelijke, voorspelbare Git- en GitHub-lifecycle voorschrijven, in samenhang met BMAD, OMP-commando's en prompts? Dit rapport scheidt bronfeiten, aanbevelingen en onzekerheden. Profielbeleid wordt onderscheiden van repository-rootinstructies.

## Samenvatting

De profielinstructies maakten BMAD leidend voor scope en acceptatie, maar beschreven Git-operaties niet end-to-end. Daardoor ontbraken eenduidige regels voor lokale commits, branches, worktrees, remote publicatie, reviews, merges en cleanup.

Aanbevolen uitgangspunt: preflight en wijzigingen beschermen; branch en worktree als aparte beslissingen behandelen; na afgerond en geverifieerd codewerk standaard lokaal committen, tenzij expliciet uitgesloten of projectbeleid anders bepaalt; en push, PR, reviewreacties en merge als afzonderlijke remote handelingen alleen na expliciete toestemming uitvoeren. Een implementatieverzoek betekent niet automatisch een nieuwe branch of worktree. “Niet pushen/mergen” betekent niet “niet lokaal committen”.

## Huidige profielregels en OMP-mechanismen

### Profiel

- Er is geen `agent/AGENTS.md` in deze profielpayload. De hoofdregels staan in `agent/RULES.md`.
- De onderzochte versie van `agent/RULES.md` maakte BMAD leidend voor substantiële taken, scope, projectartefacten en acceptatie, maar liet Git-afhandeling afhangen van een niet-beschikbare externe workflow. De huidige Git-afspraken staan rechtstreeks in `agent/RULES.md`.
- `agent/config.yml` activeert de `bmad-manager`-extensie en Advisor. `agent/WATCHDOG.md` definieert die Advisor als onafhankelijke, read-only reviewer; `agent/WATCHDOG.yml` laat hem elke beurt meekijken. Deze bestanden definiëren geen Git-workflow.
- `agent/commands/bmad:status.md` is read-only statusrapportage van BMAD-werk aan de hand van projectartefacten en de ingestelde tracker. `agent/commands/bmad:resume.md` hervat alleen één ondubbelzinnig actief item waarvan de volgende stap al is geautoriseerd.
- `agent/extensions/bmad-manager/domain/module-source.ts` richt de BMAD core-modulebron op `bmad-code-org/BMAD-METHOD`. `agent/extensions/bmad-manager/infrastructure/official-bmad-installer.ts` gebruikt de officiële `bmad-method`-installer. `agent/extensions/bmad-manager/commands/bmad.ts` geeft aan dat stabiele tags bij uitvoering worden opgelost. De concrete BMAD-versie in een doelprofiel blijkt dus niet uit deze pakketbestanden alleen.
- `docs/PROJECT-CONTEXT.md` zegt dat Beads-werk op zichzelf geen toestemming geeft voor commits; trackerstate geeft geen Git-autorisatie. Dat is een repository-randvoorwaarde, geen algemene profielregel.

### OMP (geïnstalleerd: 19.7.1)

Lokale `omp --help` en versiepassende officiële documentatie tonen:

| Mechanisme | Aantoonbare functie | Afbakening |
|---|---|---|
| `omp git` | Interactieve Git-UI met diff-viewer, staging-paneel en commit composer. | CLI-subcommand, geen aangetoonde `/git`-slashcommand. |
| `omp commit` | Genereert een commitbericht en werkt changelogs bij; `--dry-run`, `--no-changelog` en `--push` bestaan. | `--push` koppelt push na commit; pas op voor het verwarren van lokale en remote actie. |
| `omp worktree` | Worktrees tonen, aanmaken en opruimen; `add` kan een branch aanmaken of een bestaande branch gebruiken. | OMP CLI-subcommand. |
| `/wt` | OMP-slashcommand die een worktree/cwd-wisseling kan uitvoeren; OMP-documentatie beschrijft onder andere `post-checkout`-gedrag. | Slashcommand; niet hetzelfde als een verplicht patroon voor alle implementaties. |
| `agent/commands/bmad:status.md`, `bmad:resume.md` | Profielspecifieke markdown-slashcommands voor BMAD-status en hervatten. | Geen Git-commando's. |

Er is geen Git-specifieke markdown-slashcommand of Git-prompt in de onderzochte `agent/`-payload. De geregistreerde `/omp:bmad`-extensie beheert BMAD-modules in de OMP-profielomgeving; zij bestuurt niet de Git-lifecycle van een project.

## BMAD-bronfeiten en gevolgen

De officiële BMAD Method v7-documentatie zegt dat `bmad-build` na implementatie, verificatie en review een lokale, conventional commit maakt en het buildplan op `built` zet. Pushen en een PR openen komen pas nadat de gebruiker tevreden is. De documentatie zegt vervolgens Sofia te vragen het ticket als done te markeren. Een aparte code-review wijzigt ticketstatus niet. Bij een epic hoort een retrospective; Sofia voert de sluitingscheck uit en sluit het epic na bevestiging.

Daarom zijn `built`, ticket `done`, epic closure, lokale commit, push, PR en merge verschillende statussen/handelingen. De huidige profielregels leggen niet uit wanneer deze BMAD-default van toepassing is op codewerk dat niet via `bmad-build` loopt.

## Aanbevolen lifecycle

1. **Preflight:** bepaal repository, branch, eventuele PR/ticketcontext en worktrees. Lees status, staged/unstaged diff en untracked bestanden. Beschouw wijzigingen die niet duidelijk van deze taak zijn als gebruiker-eigendom. Niet overschrijven, stagen, stashen, resetten of meenemen. Bij overlap of onduidelijke herkomst: eerst afstemmen.
2. **Trackercheck (indien relevant):** gebruik uitsluitend de door het project ingestelde tracker. Controleer het bestaande ticket, acceptatiecriteria, afhankelijkheden en status; maak niet automatisch een trackeritem aan.
3. **Branch en worktree apart bepalen:** hergebruik een passende dedicated taakbranch. Maak een nieuwe branch als de huidige ongeschikt is of projectconventies dat voorschrijven. Maak geen worktree tenzij parallel werk, isolatie van wijzigingen of een expliciet verzoek dat nodig maakt.
4. **Werk en verificatie:** volg de BMAD-route en projectcriteria; houd de diff taakgebonden en stage uitsluitend eigen werk. Verifieer na de laatste wijziging.
5. **Lokale commit:** standaard lokaal committen na afgerond en geverifieerd codewerk, tenzij de gebruiker committen uitsluit of projectbeleid anders bepaalt. Een lokale commit is geen push.
6. **Publicatie/PR:** push, PR openen en PR bijwerken zijn aparte remote handelingen. Alleen uitvoeren als die expliciet zijn gevraagd/geautoriseerd; toestemming voor één ervan impliceert niet de andere.
7. **Review en fixes:** onderscheid lokale/BMAD-review van externe PR-review. Fix bevindingen binnen de geautoriseerde scope; push fixes of plaats externe reviewreacties alleen met passende toestemming.
8. **Merge en cleanup:** merge pas op expliciet verzoek/toestemming en na vereiste checks/reviews. Controleer branches en worktrees op niet-gepubliceerd werk vóór opruimen. Rapporteer commit, verificatie, remote/PR-status, trackerstatus en behouden worktrees.

## Beslismatrix (aanbeveling)

| Situatie | Branch | Worktree | Lokale commit | Toestemming | Tracker |
|---|---|---:|---|---|---|
| Kleine geïsoleerde wijziging op passende taakbranch | Hergebruik | Nee | Ja, na verificatie | Implementatieverzoek dekt lokaal werk; niet remote | Bestaand ticket volgen, zo nodig |
| Huidige branch is default/gedeeld of hoort bij ander werk | Nieuwe taakbranch indien conventie/veiligheid dat vraagt | Meestal nee | Ja na verificatie | Vraag bij onduidelijkheid of risicovolle branchkeuze | Ticketcontext behouden |
| Bestaande dirty files van gebruiker of overlap | Niet wisselen vóór inventarisatie; kies daarna | Alleen voor isolatie | Alleen eigen taakwijzigingen | Afstemmen bij overlap; nooit stilzwijgend opruimen | Geen statuswijziging zolang toewijzing onduidelijk is |
| Parallel werk of expliciete isolatie nodig | Dedicated taakbranch | Ja | Ja na verificatie | Worktree aanmaken volgens conventie/verzoek | Ticket meegeven aan uitvoering |
| Alleen “niet pushen/mergen” gevraagd | Passende branch | Nee, tenzij nodig | Ja tenzij commit ook is uitgesloten | Geen push/PR/merge | BMAD `built` sluit ticket niet vanzelf |
| Push/PR gevraagd | PR-head branch hergebruiken | Alleen indien nodig | Ja voor wijzigingen | Alleen expliciet gevraagde remote acties | Sofia/tracker volgens workflow |
| PR-review of reviewfix | Bestaande PR-branch hergebruiken | Alleen voor isolatie | Fixes lokaal committen na verificatie | Reviewcommentaar, push en merge apart | Code-review wijzigt status niet |
| Merge/cleanup | Geen nieuwe branch | Bestaande worktree alleen indien nodig | Fixcommit indien nodig | Merge/verwijderen expliciet autoriseren of volgens expliciete conventie | Sofia beheert BMAD-ticket/epicstatus |

## Voorgestelde profielrichtlijn (niet ingevoerd)

> **Git-lifecycle voor codewerk**
>
> Begin vóór wijzigingen met repository, branch, status en diff vast te stellen, inclusief staged, unstaged en untracked bestanden en relevante worktrees. Behandel wijzigingen die niet aantoonbaar bij de huidige taak horen als gebruiker-eigendom. Neem ze niet op in edits, staging of commits; overschrijf of stash ze niet. Stem bij overlap of onduidelijke herkomst eerst af.
>
> Hergebruik een passende dedicated taakbranch. Maak alleen een nieuwe branch als de huidige branch ongeschikt is of projectconventies dat vragen. Een implementatieverzoek betekent op zichzelf niet dat een nieuwe branch of worktree nodig is. Worktrees zijn apart te kiezen en alleen nodig voor isolatie, parallel werk of een expliciet verzoek; een branch kan in de huidige worktree worden gebruikt.
>
> Volg de relevante BMAD-route en projectcriteria. Na afgerond en geverifieerd codewerk is een lokale commit de standaard, tenzij de gebruiker committen uitsluit of projectbeleid anders bepaalt. Stage alleen taakwijzigingen. Niet pushen of mergen betekent niet: niet lokaal committen.
>
> Behandel push, PR openen/bijwerken, reviewreacties en merge als afzonderlijke handelingen. Voer ze alleen uit als de gebruiker die handeling expliciet vraagt of autoriseert; toestemming voor één geldt niet automatisch voor de volgende. Merge alleen na toestemming en wanneer vereiste checks/reviews zijn voldaan.
>
> Gebruik alleen de projectingestelde tracker. `built` betekent niet automatisch ticket- of epicafsluiting. Laat de BMAD Product Owner ticketstatus beheren; voer de vereiste review/retrospective en closure checks uit voordat een epic wordt gesloten. Ruim branches/worktrees niet op vóór controle op niet-gepubliceerd of niet-gecommit werk. Rapporteer commit, checks, push/PR/merge-status, trackerstatus en achtergebleven worktrees.

## Bronnen

- Profiel: `agent/RULES.md`, `agent/config.yml`, `agent/WATCHDOG.md`, `agent/WATCHDOG.yml`, `agent/commands/bmad:status.md`, `agent/commands/bmad:resume.md`, `agent/extensions/bmad-manager/domain/module-source.ts`, `agent/extensions/bmad-manager/infrastructure/official-bmad-installer.ts`, `agent/extensions/bmad-manager/commands/bmad.ts`.
- OMP v19.7.1: [CLI reference](https://github.com/can1357/oh-my-pi/blob/v19.7.1/docs/cli-reference.md), [slash-command internals](https://github.com/can1357/oh-my-pi/blob/v19.7.1/docs/slash-command-internals.md). Versie en CLI-help lokaal gecontroleerd.
- BMAD Method v7: [docs index](https://github.com/bmad-code-org/BMAD-METHOD/blob/main/docs/index.md), [Build a Change](https://github.com/bmad-code-org/BMAD-METHOD/blob/main/docs/build/build-a-change.md), [Review a Change](https://github.com/bmad-code-org/BMAD-METHOD/blob/main/docs/build/review-a-change.md), [Finish an Epic](https://github.com/bmad-code-org/BMAD-METHOD/blob/main/docs/learn/finish-an-epic.md), [Learn and Adjust](https://github.com/bmad-code-org/BMAD-METHOD/blob/main/docs/learn/learn-and-adjust.md). De geïnstalleerde tag en eventuele projectlokale overrides zijn niet vastgesteld.
- Git: [git-worktree](https://git-scm.com/docs/git-worktree), [git-commit](https://git-scm.com/docs/git-commit), [git-push](https://git-scm.com/docs/git-push).
- GitHub: [branches](https://docs.github.com/en/pull-requests/reference/branches), [pull requests](https://docs.github.com/en/pull-requests/reference/pull-requests).

## Grenzen

Dit rapport stelt aanbevelingen voor; er is geen profielbeleid gewijzigd. De actuele Git-versie, repositorybeschermingen en doelproject-BMAD-tag zijn niet vastgesteld. De profielmanager lost tags dynamisch op. Geen tests/builds of GitHub-acties uitgevoerd.
