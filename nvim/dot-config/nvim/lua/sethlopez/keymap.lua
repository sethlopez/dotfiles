-- Clear hlsearch with <Esc> in normal mode.
vim.keymap.set("n", "<Esc>", "<cmd>nohlsearch<CR>")

-- Yanking.
vim.keymap.set("n", "<Leader>y", "<cmd>%y<CR>", { desc = "[Y]ank Buffer to Register" })
vim.keymap.set("n", "<Leader>Y", "<cmd>%y+<CR>", { desc = "[Y]ank Buffer to Clipboard" })

-- Diagnostics navigation.
vim.keymap.set("n", "<Leader>q", vim.diagnostic.setloclist, { desc = "Open Diagnostic [Q]uickfix List" })

-- Terminal. <C-]> is rarely bound by terminal programs, unlike <Esc>.
vim.keymap.set("t", "<C-]>", "<C-\\><C-n>", { desc = "Exit terminal mode" })

-- Window navigation. This replaces the default <C-l>; <Esc> clears search
-- highlighting, and :redraw! and :diffupdate remain.
vim.keymap.set("n", "<C-h>", "<C-w>h", { desc = "Go to Left Window" })
vim.keymap.set("n", "<C-j>", "<C-w>j", { desc = "Go to Lower Window" })
vim.keymap.set("n", "<C-k>", "<C-w>k", { desc = "Go to Upper Window" })
vim.keymap.set("n", "<C-l>", "<C-w>l", { desc = "Go to Right Window" })

-- Window resizing. macOS takes Ctrl+arrows for Spaces and Mission Control.
vim.keymap.set("n", "<C-S-Up>", "<cmd>resize +2<CR>", { desc = "Increase Window Height" })
vim.keymap.set("n", "<C-S-Down>", "<cmd>resize -2<CR>", { desc = "Decrease Window Height" })
vim.keymap.set("n", "<C-S-Left>", "<cmd>vertical resize -2<CR>", { desc = "Decrease Window Width" })
vim.keymap.set("n", "<C-S-Right>", "<cmd>vertical resize +2<CR>", { desc = "Increase Window Width" })

-- Keep the selection after indenting.
vim.keymap.set("x", "<", "<gv", { desc = "Indent Left" })
vim.keymap.set("x", ">", ">gv", { desc = "Indent Right" })

-- Move by screen line on wrapped text, unless a count is given.
vim.keymap.set({ "n", "x" }, "j", "v:count == 0 ? 'gj' : 'j'", { expr = true, desc = "Down" })
vim.keymap.set({ "n", "x" }, "k", "v:count == 0 ? 'gk' : 'k'", { expr = true, desc = "Up" })
