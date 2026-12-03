"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Skylab's files layer (v9.17.0, the Lab's stage 1): one global workspace
folder of the reader's own plain files, a folder per exploration and a
subfolder per paper inside it. Every path the browser names is relative to
that root and is checked to stay inside it (``workspace``). The compute layer
(notebooks and their kernels) arrives in later stages and never changes where
these files live. See this package's README.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""
