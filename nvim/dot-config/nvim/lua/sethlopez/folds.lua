local M = {}

--- Fold by LSP where an attached server supports folding ranges, otherwise by
--- treesitter. Recomputed on every call, so the order of events does not matter.
---@param buf integer
---@param detaching? integer ID of a client that is detaching.
function M.update(buf, detaching)
    if not vim.api.nvim_buf_is_valid(buf) then
        return
    end
    local expr
    for _, client in ipairs(vim.lsp.get_clients({ bufnr = buf, method = "textDocument/foldingRange" })) do
        if client.id ~= detaching then
            expr = "v:lua.vim.lsp.foldexpr()"
        end
    end
    if not expr and vim.treesitter.highlighter.active[buf] then
        local lang = vim.treesitter.language.get_lang(vim.bo[buf].filetype)
        if lang and vim.treesitter.query.get(lang, "folds") then
            expr = "v:lua.vim.treesitter.foldexpr()"
        end
    end
    if not expr then
        return
    end
    for _, win in ipairs(vim.fn.win_findbuf(buf)) do
        -- [0] acts like :setlocal: the value follows the buffer, not the window.
        local wo = vim.wo[win][0]
        if wo.foldmethod ~= "expr" then
            wo.foldmethod = "expr"
        end
        -- Setting 'foldexpr' fires OptionSet, which turns off LSP folding.
        if wo.foldexpr ~= expr then
            wo.foldexpr = expr
        end
    end
end

return M
