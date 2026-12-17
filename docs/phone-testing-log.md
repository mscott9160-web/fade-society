# Phone testing log

Issues found by the automated phone tests (`.github/workflows/phone-tests.yml`) and what was done about them. The tests run on simulated phones with demo data. Sign-in, the barber screens, and the live database are not covered.

## Status

| Platform | Latest finished run | Result |
| --- | --- | --- |
| Android | [50096403375](https://github.com/mscott9160-web/fade-society/actions/runs/50096403375), commit `23d85da` | Passed |
| iPhone | [50096403375](https://github.com/mscott9160-web/fade-society/actions/runs/50096403375), commit `23d85da` | Passed |

Later changes, including the fixes for issues 6 and 7, are checked by the next run.

## Issues

| # | Platform | Issue | Cause | Fix | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | Android | Clock and battery icons were white on cream in light mode | The app did not set a status bar style | Follow the app theme (`b92ccf6`) | Confirmed in Android screenshots |
| 2 | Android | Confirmation message was hard to read | Text color did not suit the dark card | Use the card's own text color, with a contrast test (`82855fa`) | Confirmed in Android and iPhone screenshots |
| 3 | iPhone | Tests stopped before opening the app | The test driver exceeded its 3-minute start limit | Raise the limit to 10 minutes and start the simulator before the build (`b9bd143`) | Confirmed: the next run started the tests |
| 4 | iPhone | Tapping Messages just after launch left the app on Home | Likely the splash animation covering the screen and blocking taps; not proven | Let taps pass through the animation (`23d85da`) | Passed: the same early tap worked on the next run |
| 5 | iPhone | VoiceOver label read "tab 1 of 13" with five tabs | The default label counts hidden screens | Set the label from the visible tabs (`23d85da`) | Confirmed: the test checks for "4 of 5" |
| 6 | Android | Settings describes VoiceOver and "your iPhone settings" | The wording is the same on every platform | Name the right screen reader on each platform | Fixed in code, not yet seen on a phone |
| 7 | iPhone | Settings switches sat too high in their rows | iOS pins switches to the top of the row by default | Center the switches | Fixed in code, not yet seen on a phone |
