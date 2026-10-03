-- https://github.com/nvim-mini/mini.nvim
return {
    "nvim-mini/mini.nvim",
    event = "VeryLazy",
    dependencies = {
        -- Query files only; mini.ai reads them. Needs no setup.
        -- https://github.com/nvim-treesitter/nvim-treesitter-textobjects/tree/main
        { "nvim-treesitter/nvim-treesitter-textobjects", branch = "main" },
    },
    init = function()
        -- Serve plugins that ask for nvim-web-devicons from mini.icons.
        package.preload["nvim-web-devicons"] = function()
            require("mini.icons").mock_nvim_web_devicons()
            return package.loaded["nvim-web-devicons"]
        end
    end,
    config = function()
        -- https://github.com/nvim-mini/mini.nvim/blob/main/readmes/mini-icons.md
        require("mini.icons").setup()

        -- The dashboard asks for icons before the first draw, which loads this plugin
        -- early. Keep the editing modules on VeryLazy anyway.
        local function editing()
            -- https://github.com/nvim-mini/mini.nvim/blob/main/readmes/mini-ai.md
            local ai = require("mini.ai")
            local extra = require("mini.extra")
            ai.setup({
                n_lines = 500,
                custom_textobjects = {
                    F = ai.gen_spec.treesitter({ a = "@function.outer", i = "@function.inner" }),
                    c = ai.gen_spec.treesitter({ a = "@class.outer", i = "@class.inner" }),
                    o = ai.gen_spec.treesitter({
                        a = { "@conditional.outer", "@loop.outer" },
                        i = { "@conditional.inner", "@loop.inner" },
                    }),
                    g = extra.gen_ai_spec.buffer(),
                    i = extra.gen_ai_spec.indent(),
                    L = extra.gen_ai_spec.line(),
                    d = extra.gen_ai_spec.number(),
                },
                -- Keep an/in free for Neovim's built-in treesitter selection.
                mappings = { around_next = "aN", inside_next = "iN" },
            })

            -- https://github.com/nvim-mini/mini.nvim/blob/main/readmes/mini-pairs.md
            require("mini.pairs").setup({
                mappings = {
                    -- insert space pairs inside curly braces: {  }
                    [" "] = { action = "closeopen", pair = "  ", neigh_pattern = "{}" },
                },
            })

            -- https://github.com/nvim-mini/mini.nvim/blob/main/readmes/mini-splitjoin.md
            require("mini.splitjoin").setup()

            -- https://github.com/nvim-mini/mini.nvim/blob/main/readmes/mini-surround.md
            require("mini.surround").setup({
                mappings = {
                    add = "gsa",
                    delete = "gsd",
                    find = "gsf",
                    find_left = "gsF",
                    highlight = "gsh",
                    replace = "gsr",
                    update_n_lines = "gsn",
                },
            })
        end

        if vim.g.did_very_lazy then
            editing()
        else
            vim.api.nvim_create_autocmd("User", { pattern = "VeryLazy", once = true, callback = editing })
        end
    end,
}
