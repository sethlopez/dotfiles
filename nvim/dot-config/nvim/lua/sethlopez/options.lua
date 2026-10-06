-- Hide the command line when unused, and show messages in a float that times out.
-- ui2 is experimental in Neovim 0.12. Set cmdheight first; ui2 reads it on load.
vim.o.cmdheight = 0
require("vim._core.ui2").enable({ msg = { targets = "msg" } })

-- Show pending keys (counts, operators) in the statusline; the command line is hidden.
vim.o.showcmdloc = "statusline"

-- Enable saving undo history.
vim.opt.undofile = true

-- Decrease swap file update time.
vim.opt.updatetime = 250

-- Decrease mapped sequence wait time.
vim.opt.timeoutlen = 300

-- Enable the mouse.
vim.opt.mouse = "a"

-- Disable showing the mode.
vim.opt.showmode = false

-- Enable new splits to open right or below.
vim.opt.splitright = true
vim.opt.splitbelow = true

-- Enable hybrid line numbers.
vim.opt.number = true
vim.opt.relativenumber = true

-- Enable break indent.
vim.opt.breakindent = true

-- Enable smart-case searching.
vim.opt.ignorecase = true
vim.opt.smartcase = true

-- Enable the signcolumn.
vim.opt.signcolumn = "yes"

-- Enable display of whitespace characters.
vim.opt.list = true
vim.opt.listchars = { tab = "» ", nbsp = "␣", space = "·", extends = "…" }

-- Enable substitution previews.
vim.opt.inccommand = "split"

-- Enable highlighting the cursor line.
vim.opt.cursorline = true

-- Set the number of lines to display above/below the cursor line.
vim.opt.scrolloff = 10

-- Enable confirmation dialog when performing an operation that could fail due
-- to unsaved changes.
vim.opt.confirm = true

-- Save only files and layout in sessions. Help, terminal and empty buffers restore
-- badly.
vim.opt.sessionoptions = { "buffers", "curdir", "folds", "tabpages", "winsize" }

-- Round the borders of floating windows that do not set their own.
vim.o.winborder = "rounded"

-- Start with folds open, and show folded lines with their highlighting.
vim.o.foldlevelstart = 99
vim.o.foldtext = ""

-- Restore the view on jumps, and keep the text in place when a split opens.
vim.o.jumpoptions = "clean,stack,view"
vim.o.splitkeep = "screen"
vim.o.smoothscroll = true

-- Let visual-block selections extend past the end of short lines.
vim.o.virtualedit = "block"

-- Load .nvim.lua from the startup directory and its parents, once approved with :trust.
vim.o.exrc = true

-- Detect the shell files in this repository by their dot- names, and the installed
-- links that Neovim reads as conf. ~/.zshrc and ~/.zprofile are detected already.
vim.filetype.add({
    filename = {
        [".aliases"] = "sh",
        [".exports"] = "sh",
        [".fzfrc"] = "sh",
    },
    pattern = {
        [".*/zsh/dot%-z[^/]*"] = "zsh",
        [".*/shell/dot%-aliases"] = "sh",
        [".*/shell/dot%-exports"] = "sh",
        [".*/shell/dot%-fzfrc"] = "sh",
    },
})
