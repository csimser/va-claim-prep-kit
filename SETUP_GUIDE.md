# Setup guide

The main path is the browser app. The hosted page needs no install. The
offline download is one HTML file. Open that file in the browser. WSL is
not required for the browser app.

The Python kit is the alternative. That path still uses WSL on Windows,
plus Claude Code and the redaction tools.

## Browser app

Hosted page: open the published page in a current desktop browser. After
the first visit, install it from the browser menu if you want it to keep
working offline.

Offline file:
1. Download `va-claim-prep.html`.
2. Open that file in the browser.

Redaction and OCR work without a network. Analysis still needs a
connection to api.anthropic.com.

## Python alternative

Work top to bottom if you choose the Python kit. You only do this once.

On Windows, use the WSL steps. On Mac or Linux, skip to the Mac or Linux
section near the bottom.

## How to read this guide

Each step is one of two kinds:

- Command: a block you copy and paste into the terminal, then press Enter.
  Paste the whole block at once, even when it is several lines.

- Manual step: something you do yourself, such as click a button, restart
  the computer, type a password, or drag a file. Do not paste these
  descriptions into the terminal.

If a block needs a value only you know, the placeholder is shown in
capitals with a note under it.

## Before you start: account requirement

Manual step: set up a paid Claude account (Pro or higher) at
https://claude.com before you begin.

Claude Code requires a paid Claude account. There is no free tier that
runs this kit.

Analyzing a full medical record set uses a lot of tokens. A large record
set may require a higher usage tier or extra purchased usage. You may hit
usage limits mid-run. The batch design in `prompts/ANALYSIS_PROMPT.md`
appends results as it goes, so you can stop and resume. Check current
plans and pricing at https://claude.com.

## Part 1. Install WSL (Windows only)

WSL (Windows Subsystem for Linux) runs Linux inside Windows. It is the
supported Windows path for this kit.

Requirements: Windows 10 version 2004 or newer, or Windows 11.

### Step 1. Open PowerShell as Administrator

Manual step:

1. Click Start, type `PowerShell`
2. Right-click Windows PowerShell and choose Run as administrator
3. Click Yes when Windows asks for permission

A normal terminal cannot grant itself administrator rights. WSL will not
install without them.

### Step 2. Install WSL

Command, paste into the PowerShell window:

```powershell
wsl --install
```

This installs WSL and Ubuntu. Let it finish.

### Step 3. Restart the computer

Manual step: restart Windows now.

WSL will not work until you reboot.

If you want to restart from the keyboard, the PowerShell command below
does it. It restarts immediately with no confirmation. Save and close
your work first.

Command (optional), paste into PowerShell:

```powershell
Restart-Computer
```

### Step 4. Create your Ubuntu username and password

Manual step:

After the reboot, Ubuntu opens on its own. If it does not, find Ubuntu in
the Start menu and open it. The first launch takes a minute, then it asks
you to create:

- A username: lowercase, no spaces
- A password: characters will not appear as you type. That is normal.
  Type it, press Enter, then type it again to confirm.

Write that password down. You need it every time you install software.

This prompt comes from Ubuntu itself. It will not continue until you
answer it.

### Step 5. Update Ubuntu

Command, paste into the Ubuntu terminal:

```bash
sudo apt update && sudo apt upgrade -y
```

It asks for the password you just made. Let it finish. This can take
several minutes on a fresh install.

## Part 2. Install Claude Code

Confirm the current install command on the official Claude Code setup
page before you run anything:
https://docs.anthropic.com/en/docs/claude-code/setup

The native installer below is the current recommended method. Install
methods change. The official docs are the source to trust if this file
and that page disagree.

### Step 6. Install Claude Code

Command:

```bash
curl -fsSL https://claude.ai/install.sh | bash
```

If that command fails, use the command on the official setup page.

### Step 7. Verify it installed

Command:

```bash
claude --version
```

If that prints a version, continue. If it says command not found, open a
new terminal, or run:

```bash
source ~/.bashrc
```

Then try `claude --version` again. If it still fails, follow the PATH
notes on the official setup page.

### Step 8. Log in

Command, starts Claude Code:

```bash
claude
```

Manual step: the first run walks you through logging in to your paid
Anthropic account. It usually prints a link to open in the browser. Open
it, authorize, and come back to the terminal.

Command, once you are logged in, type this inside Claude Code to exit:

```
/exit
```

The browser login has to be done by you.

## Part 3. Install the redaction tool dependencies

`redact.py` needs Python 3, Tesseract for OCR, and a few Python libraries.
A virtual environment is the recommended way to install those libraries.

### Step 9. Install Tesseract and Python tools

Command:

```bash
sudo apt install -y tesseract-ocr python3-pip python3-venv
```

### Step 10. Create a virtual environment and install the libraries

Command:

```bash
python3 -m venv ~/.venvs/va-claim-prep-kit
source ~/.venvs/va-claim-prep-kit/bin/activate
python3 -m pip install pymupdf pytesseract pillow numpy
```

In every new terminal, activate the environment before you run the kit:

```bash
source ~/.venvs/va-claim-prep-kit/bin/activate
```

To make that automatic, run this once:

```bash
echo 'source ~/.venvs/va-claim-prep-kit/bin/activate' >> ~/.bashrc
```

## Part 4. Verify the install

Run these one at a time and read the output.

### Step 11. Check Tesseract

Command:

```bash
tesseract --version
```

This should print a version number, for example `tesseract 5.3.4`.

### Step 12. Check the Python libraries

Command, with the virtual environment active:

```bash
python3 -c "import pymupdf, pytesseract, PIL; print('all libraries OK')"
```

This must print `all libraries OK`. If it names a missing module, go back
to Step 10.

### Step 13. Run the redaction tests

The kit ships with a test suite that uses synthetic fake-identity
fixtures. It does not open your real records.

Command, from inside the kit folder, with the virtual environment active:

```bash
cd ~/va-claim-prep-kit && python3 test_redact.py
```

If tests fail, fix that before redacting anything real.

Optional live check of the rating-schedule download, when you have a
network connection:

```bash
python3 test_fetch_38cfr.py
```

If the machine is offline, that script prints SKIP and exits 0.

## Part 5. Set up the working folder

### Step 14. Create the folder

Command:

```bash
mkdir -p ~/va-claim-prep-kit && cd ~/va-claim-prep-kit && pwd
```

`pwd` prints the full path.

Keep the whole `va-claim-prep-kit` folder together. The scripts create
their working folders next to themselves, and the prompts refer to those
paths.

### Step 15. Get the kit files into WSL

Command, opens this folder in Windows File Explorer:

```bash
cd ~/va-claim-prep-kit && explorer.exe .
```

Manual step: a Windows Explorer window opens. Drag the kit files into it.
Later you will drag PDFs into `originals/`.

If `explorer.exe` does not work, print the Windows path and paste it into
File Explorer:

```bash
echo "\\\\wsl.localhost\\$WSL_DISTRO_NAME\\home\\$USER\\va-claim-prep-kit"
```

To copy from Windows Downloads instead of dragging:

```bash
ls /mnt/c/Users/
```

```bash
cp -r "/mnt/c/Users/WINDOWSNAME/Downloads/va-claim-prep-kit/." ~/va-claim-prep-kit/
```

Replace `WINDOWSNAME` with the Windows username from the first command.

### Step 16. First run of the redaction tool

Command, with the virtual environment active:

```bash
cd ~/va-claim-prep-kit && python3 redact.py
```

Manual step: the script prints its disclaimer and waits. Type
`I UNDERSTAND` and press Enter. It will not continue otherwise.

It then creates an `originals/` folder and prints the path, including the
`\\wsl.localhost\` path if you are on WSL.

Command, opens the `originals/` folder:

```bash
explorer.exe ~/va-claim-prep-kit/originals
```

Put the PDFs in that folder, then run the redact command again.

### Step 17. Install the kit command

Command, from inside the kit folder, with the virtual environment active:

```bash
cd ~/va-claim-prep-kit && python3 -m pip install -r requirements.txt && python3 -m pip install -e .
```

This adds the `va-claim-prep` command. `python3 redact.py` and
`python3 fetch_38cfr.py` still work without it.

## Mac setup

### Step M1. Install Homebrew

Command:

```bash
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```

Skip this if Homebrew is already installed. If the command fails, check
https://brew.sh.

Manual step: Homebrew asks for the Mac password and may prompt to install
Apple's Command Line Tools. Accept that and let it finish.

Command, on Apple Silicon Macs, add Homebrew to PATH in this session:

```bash
eval "$(/opt/homebrew/bin/brew shellenv)"
```

### Step M2. Install Tesseract and the Python libraries

Command:

```bash
brew install tesseract python
python3 -m venv ~/.venvs/va-claim-prep-kit
source ~/.venvs/va-claim-prep-kit/bin/activate
python3 -m pip install pymupdf pytesseract pillow numpy
```

Activate that environment in every new terminal before running the kit.

### Step M3. Install Claude Code

Confirm the current command at
https://docs.anthropic.com/en/docs/claude-code/setup
before you run it.

Command:

```bash
curl -fsSL https://claude.ai/install.sh | bash
```

### Step M4. Log in

Command:

```bash
claude
```

Manual step: authorize in the browser when prompted, then type `/exit`.

### Step M5. Verify

Run one at a time, with the virtual environment active:

```bash
tesseract --version
```

```bash
python3 -c "import pymupdf, pytesseract, PIL; print('all libraries OK')"
```

```bash
cd ~/va-claim-prep-kit && python3 test_redact.py
```

### Step M6. Install the kit command and run it

Command, from inside the kit folder:

```bash
cd ~/va-claim-prep-kit && python3 -m pip install -r requirements.txt && python3 -m pip install -e .
va-claim-prep redact
```

Manual step: type `I UNDERSTAND` when prompted.

Command, opens the `originals/` folder in Finder:

```bash
open ~/va-claim-prep-kit/originals
```

## Linux setup

Debian and Ubuntu commands are shown. Adjust the package manager for
another distro (`dnf`, `pacman`, and so on).

### Step L1. Install Tesseract and the Python libraries

Command:

```bash
sudo apt update
sudo apt install -y tesseract-ocr python3-pip python3-venv curl
python3 -m venv ~/.venvs/va-claim-prep-kit
source ~/.venvs/va-claim-prep-kit/bin/activate
python3 -m pip install pymupdf pytesseract pillow numpy
```

### Step L2. Install Claude Code

Confirm the current command at
https://docs.anthropic.com/en/docs/claude-code/setup

Command:

```bash
curl -fsSL https://claude.ai/install.sh | bash
```

### Step L3. Log in

Command:

```bash
claude
```

Manual step: authorize in the browser, then type `/exit`.

### Step L4. Verify

Run one at a time, with the virtual environment active:

```bash
tesseract --version
```

```bash
python3 -c "import pymupdf, pytesseract, PIL; print('all libraries OK')"
```

```bash
cd ~/va-claim-prep-kit && python3 test_redact.py
```

### Step L5. Install the kit command and run it

Command, from inside the kit folder:

```bash
cd ~/va-claim-prep-kit && python3 -m pip install -r requirements.txt && python3 -m pip install -e .
va-claim-prep redact
```

Manual step: type `I UNDERSTAND` when prompted.

## Everyday commands

| Command | What it does |
|---|---|
| `cd ~/va-claim-prep-kit` | Go to the kit folder |
| `source ~/.venvs/va-claim-prep-kit/bin/activate` | Activate the Python environment |
| `claude` | Start Claude Code in the current folder |
| `/exit` | Quit Claude Code |
| `va-claim-prep` | Walk through the kit steps. Each step can be skipped. |
| `va-claim-prep check` | Check Python, Tesseract, and packages |
| `va-claim-prep redact` | Run the redaction tool |
| `va-claim-prep fetch-rules` | Download the VA rating schedule |
| `va-claim-prep analyze` | Fill the analysis prompt |
| `va-claim-prep exam-prep` | Fill the C&P exam prep prompt |
| `va-claim-prep test` | Run the redaction tests |
| `python3 redact.py` | Same as `va-claim-prep redact` |
| `python3 fetch_38cfr.py` | Same as `va-claim-prep fetch-rules` |
| `python3 test_redact.py` | Same as `va-claim-prep test` |
| `python3 test_fetch_38cfr.py` | Smoke-test the rating-schedule download |
| `ls` | List files in the current folder |
| `pwd` | Show the current folder path |
| `source ~/.bashrc` | Reload shell settings after an install |
| `explorer.exe .` | On WSL, open the current folder in File Explorer |
| `wsl -l -v` | In PowerShell, list installed WSL distros |

## File locations on WSL

Command, prints the WSL home folder as Windows sees it:

```bash
echo "\\\\wsl.localhost\\$WSL_DISTRO_NAME\\home\\$USER"
```

- WSL files, seen from Windows: run the command above
- Windows files, seen from WSL: `/mnt/c/Users/YourWindowsName/`
- Keep working files inside WSL (`~/va-claim-prep-kit`), not in `/mnt/c/`.
  Work across `/mnt/c/` is much slower, and OCR on hundreds of pages is
  already slow.

## Troubleshooting

| Problem | Fix |
|---|---|
| `wsl: command not found` | Windows is too old. Update to Windows 10 version 2004 or newer, or Windows 11. |
| `claude: command not found` after install | Open a new terminal, or run `source ~/.bashrc`. If it still fails, check PATH on the official Claude Code setup page. |
| pip cannot find packages after a new terminal | Activate the virtual environment from Step 10. |
| `ModuleNotFoundError` for `pymupdf` or `va_claim_prep` | Activate the virtual environment. Re-run Step 10 for packages, and Step 17 for the kit command. |
| Tesseract errors, or OCR does nothing | Install Tesseract. On Ubuntu or WSL: `sudo apt install -y tesseract-ocr`. |
| `explorer.exe: command not found` | Use the fallback path command in Step 15. |
| Cannot find files from Windows | Run the path command under File locations on WSL. |
| Redaction is very slow | OCR at 300 DPI on scanned records takes minutes per large file. Let it run. |
| `fetch_38cfr.py` fails or stops early | Government endpoints throttle and change. The script keeps what it downloaded and prints fallback instructions. The kit can still run without a local copy. |

## Items that go stale

Check these against the official sources rather than trusting this file:

- Claude Code install command: https://docs.anthropic.com/en/docs/claude-code/setup
- Homebrew install command: https://brew.sh
- Claude plans and pricing: https://claude.com
