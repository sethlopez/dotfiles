-- Wrap long lines at word boundaries. 'wrap' is already on by default.
vim.opt_local.linebreak = true

vim.b.undo_ftplugin = (vim.b.undo_ftplugin or "") .. "\n setlocal linebreak<"
