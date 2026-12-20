# Czujka

Aplikacja na Maca i Windows 11, która pilnuje stron z dorywczymi zadaniami online (badania, trenowanie AI, drobne zlecenia, testowanie) i powiadamia, gdy pojawi się coś nowego.

## Pobieranie

Najnowsza wersja jest zawsze w zakładce [Releases](../../releases/latest):

- **Windows 11:** `Czujka-Windows.exe`
- **Mac z procesorem Apple (M1 lub nowszy):** `Czujka-Mac.zip`

Aplikacja nie ma płatnego podpisu wydawcy, więc przy pierwszym uruchomieniu system może pokazać ostrzeżenie.

## Jak działa

1. Co kilka lub kilkadziesiąt minut pobiera publiczne listy ofert. Nie loguje się na żadne konta.
2. Porównuje je z tym, co już widziała, i ocenia nowe oferty od 0 do 100 na komputerze użytkownika.
3. O pasujących powiadamia. Kliknięcie otwiera okienko z linkiem do zadania.
4. Co 12 godzin szuka nowych platform w publicznych spisach.

Powiadomienia na telefon (przez ntfy) i pomoc Gemini są opcjonalne i domyślnie wyłączone.

## Dla osób zmieniających kod

| Co | Gdzie |
|---|---|
| Pilnowane strony i ich zasady | `scripts/build-data.mjs` |
| Opisy platform i wzorce oszustw | `badania/` |
| Ocena ofert i rozpoznawanie sprzętu | `engine/score.js`, `engine/gear.js` |
| Okna aplikacji | `ui/` |

```
npm ci
npm test        # testy
npm run dane    # składa data/ i dane/pakiet.json
npm start       # uruchamia aplikację
```

**Nowa lista stron bez nowej wersji:** zwiększ `wydanie` w `data/aktualizacje.json`, uruchom `npm run dane` i wyślij zmiany do gałęzi `main`. Zainstalowane aplikacje pobiorą `dane/pakiet.json` same.

**Nowa wersja aplikacji:** zwiększ `version` w `package.json`, dopisz sekcję w `ZMIANY.md` i wyślij zmiany do `main`. GitHub zbuduje paczki, sprawdzi je na Macu i Windows i dopiero wtedy opublikuje.
