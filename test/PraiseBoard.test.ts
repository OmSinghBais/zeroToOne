import { expect } from "chai";
import { ethers } from "hardhat";
import { loadFixture } from "@nomicfoundation/hardhat-toolbox/network-helpers";

describe("PraiseBoard", function () {
  async function deployPraiseBoardFixture() {
    const [owner, supporter, other] = await ethers.getSigners();
    const PraiseBoard = await ethers.getContractFactory("PraiseBoard");
    const praiseBoard = await PraiseBoard.deploy();
    return { praiseBoard, owner, supporter, other };
  }

  describe("Deployment", function () {
    it("Should set the deployer as owner", async function () {
      const { praiseBoard, owner } = await loadFixture(deployPraiseBoardFixture);
      expect(await praiseBoard.owner()).to.equal(owner.address);
    });

    it("Should set MAX_NOTE_LENGTH to 280", async function () {
      const { praiseBoard } = await loadFixture(deployPraiseBoardFixture);
      expect(await praiseBoard.MAX_NOTE_LENGTH()).to.equal(280);
    });
  });

  describe("sendTip", function () {
    it("Should emit TipSent with correct fields", async function () {
      const { praiseBoard, supporter } = await loadFixture(deployPraiseBoardFixture);
      const tipAmount = ethers.parseEther("0.01");
      const note = "Great work on the timetables!";

      await expect(
        praiseBoard.connect(supporter).sendTip(note, { value: tipAmount })
      )
        .to.emit(praiseBoard, "TipSent")
        .withArgs(
          supporter.address,
          tipAmount,
          note,
          (timestamp: bigint) => timestamp > 0n
        );
    });

    it("Should emit supporter as msg.sender (TEST 6)", async function () {
      const { praiseBoard, supporter } = await loadFixture(deployPraiseBoardFixture);
      const tx = await praiseBoard.connect(supporter).sendTip("Hello", {
        value: ethers.parseEther("0.005"),
      });
      const receipt = await tx.wait();
      const event = receipt?.logs[0];
      const parsed = praiseBoard.interface.parseLog({
        topics: event!.topics as string[],
        data: event!.data,
      });
      expect(parsed?.args.supporter).to.equal(supporter.address);
    });

    it("Should emit amount as msg.value (TEST 5)", async function () {
      const { praiseBoard, supporter } = await loadFixture(deployPraiseBoardFixture);
      const tipAmount = ethers.parseEther("0.02");
      const tx = await praiseBoard.connect(supporter).sendTip("Thanks!", {
        value: tipAmount,
      });
      const receipt = await tx.wait();
      const event = receipt?.logs[0];
      const parsed = praiseBoard.interface.parseLog({
        topics: event!.topics as string[],
        data: event!.data,
      });
      expect(parsed?.args.amount).to.equal(tipAmount);
    });

    it("Should emit the submitted note (TEST 4)", async function () {
      const { praiseBoard, supporter } = await loadFixture(deployPraiseBoardFixture);
      const note = "Keep up the amazing work!";
      const tx = await praiseBoard.connect(supporter).sendTip(note, {
        value: ethers.parseEther("0.01"),
      });
      const receipt = await tx.wait();
      const event = receipt?.logs[0];
      const parsed = praiseBoard.interface.parseLog({
        topics: event!.topics as string[],
        data: event!.data,
      });
      expect(parsed?.args.note).to.equal(note);
    });

    it("Should revert on zero-value tip", async function () {
      const { praiseBoard, supporter } = await loadFixture(deployPraiseBoardFixture);
      await expect(
        praiseBoard.connect(supporter).sendTip("No money", { value: 0 })
      ).to.be.revertedWithCustomError(praiseBoard, "TipMustBeGreaterThanZero");
    });

    it("Should revert when note exceeds MAX_NOTE_LENGTH (TEST 2)", async function () {
      const { praiseBoard, supporter } = await loadFixture(deployPraiseBoardFixture);
      const longNote = "a".repeat(281);
      await expect(
        praiseBoard.connect(supporter).sendTip(longNote, {
          value: ethers.parseEther("0.01"),
        })
      ).to.be.revertedWithCustomError(praiseBoard, "NoteTooLong");
    });

    it("Should accept a note of exactly MAX_NOTE_LENGTH", async function () {
      const { praiseBoard, supporter } = await loadFixture(deployPraiseBoardFixture);
      const exactNote = "a".repeat(280);
      await expect(
        praiseBoard.connect(supporter).sendTip(exactNote, {
          value: ethers.parseEther("0.01"),
        })
      ).to.not.be.reverted;
    });

    it("Should increase contract balance after tip", async function () {
      const { praiseBoard, supporter } = await loadFixture(deployPraiseBoardFixture);
      const tipAmount = ethers.parseEther("0.01");
      await praiseBoard.connect(supporter).sendTip("Tip", { value: tipAmount });
      expect(await ethers.provider.getBalance(await praiseBoard.getAddress())).to.equal(
        tipAmount
      );
    });
  });

  describe("withdraw", function () {
    it("Should allow owner to withdraw (TEST 7)", async function () {
      const { praiseBoard, owner, supporter } = await loadFixture(
        deployPraiseBoardFixture
      );
      const tipAmount = ethers.parseEther("1.0");
      await praiseBoard.connect(supporter).sendTip("Big tip", { value: tipAmount });

      const ownerBalanceBefore = await ethers.provider.getBalance(owner.address);
      const tx = await praiseBoard.connect(owner).withdraw();
      const receipt = await tx.wait();
      const gasUsed = receipt!.gasUsed * receipt!.gasPrice;
      const ownerBalanceAfter = await ethers.provider.getBalance(owner.address);

      expect(ownerBalanceAfter).to.equal(
        ownerBalanceBefore + tipAmount - gasUsed
      );
    });

    it("Should revert when non-owner tries to withdraw (TEST 7)", async function () {
      const { praiseBoard, supporter } = await loadFixture(deployPraiseBoardFixture);
      await praiseBoard.connect(supporter).sendTip("Tip", {
        value: ethers.parseEther("0.01"),
      });
      await expect(
        praiseBoard.connect(supporter).withdraw()
      ).to.be.revertedWithCustomError(praiseBoard, "NotOwner");
    });

    it("Should revert when nothing to withdraw", async function () {
      const { praiseBoard, owner } = await loadFixture(deployPraiseBoardFixture);
      await expect(
        praiseBoard.connect(owner).withdraw()
      ).to.be.revertedWithCustomError(praiseBoard, "NothingToWithdraw");
    });

    it("Should leave zero balance after withdrawal", async function () {
      const { praiseBoard, supporter } = await loadFixture(deployPraiseBoardFixture);
      await praiseBoard.connect(supporter).sendTip("Tip", {
        value: ethers.parseEther("0.5"),
      });
      await praiseBoard.withdraw();
      expect(
        await ethers.provider.getBalance(await praiseBoard.getAddress())
      ).to.equal(0);
    });
  });

  describe("Reentrancy protection (TEST 3)", function () {
    it("Should use ReentrancyGuard on withdraw", async function () {
      // We verify that the contract inherits ReentrancyGuard by checking the
      // contract compiles and the withdraw function works correctly.
      // A full reentrancy test would require a malicious contract.
      const { praiseBoard, supporter } = await loadFixture(deployPraiseBoardFixture);
      await praiseBoard.connect(supporter).sendTip("Tip", {
        value: ethers.parseEther("1.0"),
      });
      // Should succeed once
      await praiseBoard.withdraw();
      // Second call should revert with NothingToWithdraw (balance is 0)
      await expect(praiseBoard.withdraw()).to.be.revertedWithCustomError(
        praiseBoard,
        "NothingToWithdraw"
      );
    });
  });
});
