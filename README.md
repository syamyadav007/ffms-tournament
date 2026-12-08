# Free Fire Magnitude Series: Tournament Manager

Magnitude 2026 | Department of Youth Capital

A website that runs fully offline in your browser. No installation, server or internet needed.

## 1. Launch

1. **Extract the zip first.** Do not open files from inside the zip.
2. Open the `ffms-website` folder and double-click **`index.html`**.
3. Use Chrome or Edge.

Your data is stored inside **that browser on that computer**. So during the event:

- Always use the same computer, browser and folder location.
- Do not use Incognito or Private mode.
- Do not clear browsing data.
- Download a backup after every match.

## 2. Add groups and squads

1. Open **Groups**. "Group A" already exists. Press **Add group** for B, C, D.
2. Use **Rename**, **Squad slots** (change the number of squads) or **Delete** on each group.
3. Choose the group in the **Group** box at the top of the page.
4. Open **Squad Registration** and type the squad and player names. Changes save as you type.
   Press **Enter** to move down a column.
5. **Add squad** and **Remove** change the list. **Export CSV / Excel** downloads it.

A squad is "Complete" when it has a name and 4 players.

## 3. Enter match results

1. Open **Match Management**, press **Add match**, and set a date and time if you like.
2. Press **Start (set Live)** when the match begins.
3. Press **Scorecard**. Enter results in either way:
   - Type **Placement** and **Kills** in the table, or
   - Use **Quick entry**: `squad-number placement kills`, then Enter.
     `7 1 9` means squad 7 finished 1st with 9 kills.
4. Press **Finalise results** and confirm. The leaderboard updates at once.

**Correct a mistake:** open the scorecard, press **Edit results**, change it, press **Save changes**.

**A squad was absent:** leave its row blank. It counts as did not play.

**Player statistics:** tick **Enter kills for each player** before typing. The squad total is added up
for you. Blank means the player did not play; `0` means they played without a kill.

## 4. Scoring rules (change them in Settings)

- Total = placement points + (kills x points per kill)
- Placement 1 to 12: 12, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 0
- 1 point per kill
- Leaderboard order: overall points, then total kills, then Booyahs.
  If everything is equal, the lower squad number is listed first, so decide such ties by your rulebook.

Only **completed** matches count. Changing the scoring rules recalculates all earlier matches.

## 5. Back up and restore

- **Backup:** Settings > **Download backup**. You get a `.json` file. Copy it to a pen drive or Drive.
- **Restore:** Settings > **Restore from backup**, pick the file, confirm. The file is checked first.
- **Made a mistake?** Settings > **Undo last restore or reset**.
- **Move to another laptop:** download a backup on the old one and restore it on the new one.

A backup includes players' contact details. Share it only with organisers.

## 6. Public display for spectators

Click **Open public display** in the menu. It opens a read-only page in a new tab.
Drag that tab to a projector or second screen and press **Full screen**.
It updates when you save in the admin tab **on the same computer and browser**.

## 7. Exports and printing

CSV and Excel buttons are on registration, scorecards, leaderboard and player statistics.
For PDF, press **Print / PDF** and choose **Save as PDF** as the printer.

## Limits to know

- **No sync between devices.** Phones and other laptops do not see your results. That needs a
  backend (server, database and logins), which is not part of this version.
- **The admin PIN is not real security.** It stops accidental edits only. The public display is
  read-only on screen, but anyone using your computer can open the admin pages. Do not leave it unattended.
- **Substitutes:** player statistics follow the player's slot (1 to 4). Renaming a slot moves its
  past kills to the new name. Record this in your notes if you use a substitute.

## Try it first

Dashboard > **Try it with demo data** (or Settings > Load demo data). Demo names start with "Demo".
Clear it before the real tournament.

## Source code

| File | What it does |
|---|---|
| `index.html` | The single page that loads everything |
| `js/core.js` | Scoring, ranking, validation, backup checks (read this first) |
| `js/ui.js` | Saving to the browser, messages, dialogs |
| `js/views.js` | What each page looks like |
| `js/app.js` | What happens when you click or type |
| `js/export.js` | CSV and Excel files |
| `css/styles.css` | Colours and layout |
| `css/fonts.css` | Embedded fonts (licences in `licenses/`) |
| `tests/core.test.js` | Automatic checks. With Node.js installed: `node --test tests/core.test.js` |
