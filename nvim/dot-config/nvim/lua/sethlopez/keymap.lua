-- Clear hlsearch with <Esc> in normal mode.
vim.keymap.set("n", "<Esc>", "<cmd>nohlsearch<CR>")

-- Yanking.
vim.keymap.set("n", "<Leader>y", "<cmd>%y<CR>", { desc = "[Y]ank Buffer to Register" })
vim.keymap.set("n", "<Leader>Y", "<cmd>%y+<CR>", { desc = "[Y]ank Buffer to Clipboard" })

-- Diagnostics navigation.
vim.keymap.set("n", "<Leader>q", vim.diagnostic.setloclist, { desc = "Open Diagnostic [Q]uickfix List" })

-- Terminal. <C-]> is rarely bound by terminal programs, unlike <Esc>.
vim.keymap.set("t", "<C-]>", "<C-\\><C-n>", { desc = "Exit terminal mode" })
