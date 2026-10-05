-- https://github.com/nvim-treesitter/nvim-treesitter/tree/main
return {
    "nvim-treesitter/nvim-treesitter",
    branch = "main",
    lazy = false,
    build = ":TSUpdate",
    config = function()
        local ts = require("nvim-treesitter")

        -- Building parsers needs the tree-sitter CLI and a C compiler.
        local can_install = vim.fn.executable("tree-sitter") == 1 and vim.fn.executable("cc") == 1
        if can_install then
            -- comment and regex are only injected into other languages, so the
            -- FileType autocmd below never installs them.
            ts.install({
                "bash",
                "c",
                "comment",
                "diff",
                "git_rebase",
                "html",
                "lua",
                "luadoc",
                "markdown",
                "markdown_inline",
                "query",
                "regex",
                "vim",
                "vimdoc",
                "zig",
            })
        end

        local available = nil
        vim.api.nvim_create_autocmd("FileType", {
            desc = "Enable treesitter highlighting and indentation",
            group = vim.api.nvim_create_augroup("sethlopez-treesitter", { clear = true }),
            callback = function(event)
                local buf = event.buf
                local lang = vim.treesitter.language.get_lang(event.match)
                if not lang then
                    return
                end

                local function enable()
                    if not vim.api.nvim_buf_is_valid(buf) or not vim.treesitter.query.get(lang, "highlights") then
                        return
                    end
                    if not pcall(vim.treesitter.start, buf, lang) then
                        return
                    end
                    if lang == "ruby" then
                        -- Ruby also needs regex highlighting, and its treesitter indentation is poor.
                        vim.bo[buf].syntax = vim.bo[buf].filetype
                    elseif vim.treesitter.query.get(lang, "indents") then
                        vim.bo[buf].indentexpr = "v:lua.require'nvim-treesitter'.indentexpr()"
                    end
                    require("sethlopez.folds").update(buf)
                end

                if vim.treesitter.language.add(lang) then
                    enable()
                elseif can_install then
                    -- Install missing parsers on first use.
                    available = available or ts.get_available()
                    if vim.tbl_contains(available, lang) then
                        ts.install({ lang }):await(vim.schedule_wrap(enable))
                    end
                end
            end,
        })
    end,
}
