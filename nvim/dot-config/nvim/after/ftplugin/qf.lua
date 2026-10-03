-- Close with q. The last window cannot be closed, so delete the buffer instead.
vim.keymap.set("n", "q", function()
    if not pcall(vim.cmd.close) then
        vim.cmd.bdelete()
    end
end, { buffer = true, desc = "Close Window" })

vim.b.undo_ftplugin = (vim.b.undo_ftplugin or "") .. "\n silent! nunmap <buffer> q"
